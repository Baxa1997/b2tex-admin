/**
 * Exhibitions: the calendar B2Tex staff keep (Admin → Events) and
 * manufacturers and buyers see (Exhibitions), with the stand requests and
 * guest registrations of the partner events.
 *
 * ucode tables:
 *   exhibition        one row per event
 *   exhibition_entry  a company taking part: a manufacturer's stand request or a
 *                     buyer's guest registration; one row per company and event
 *
 * A reader gets the published events (a cancelled one stays in the calendar,
 * marked), their own company's entry, and numbers: how many stands are left
 * and how many manufacturers hold one. Who else takes part is for B2Tex staff
 * only: a factory's name is not shown to a buyer who has not opened its
 * passport, and an exhibitor list would show it.
 *
 * ucode has no transactions, so whatever changes an event or its entries runs
 * one at a time per event (queue.ts): two managers cannot give out the last
 * stand twice.
 */
import "server-only";
import { CONTENT_LANGS, type Texts } from "@/data/content";
import {
  ENTRY_STATUSES,
  EXHIBITION_DIRECTIONS,
  EXHIBITION_KINDS,
  EXHIBITION_RULES,
  EXHIBITION_STATUSES,
  STAND_AREAS,
  isActive,
  takesEntries,
  type Entry,
  type EntryStatus,
  type Exhibition,
  type ExhibitionStatus,
  type Session,
} from "@/data/exhibitions";
import { daysBetween, isDay, today } from "@/data/orders";
import type { Me } from "@/data/types";
import { fail, int, notFound, oneOf, text } from "./api";
import { dropMarksOn, marksOf, setMark } from "./marks";
import { iso, type OrgRow } from "./orgs";
import { inOrder } from "./queue";
import { ucode } from "./ucode";

type Row = {
  guid: string;
  code?: string | null;
  name?: string | null;
  kind?: string | null;
  direction?: string | null;
  country?: string | null;
  city?: string | null;
  venue?: string | null;
  organiser?: string | null;
  starts_on?: string | null;
  ends_on?: string | null;
  partner?: boolean | null;
  stands?: number | null;
  url?: string | null;
  about_en?: string | null;
  about_ru?: string | null;
  about_uz?: string | null;
  programme?: string | null;
  status?: string | null;
  added_by_name?: string | null;
  changed_by_name?: string | null;
  created_at?: string | null;
};

type EntryRow = {
  guid: string;
  code?: string | null;
  exhibition_id?: string | null;
  exhibition_id_data?: Row | null;
  organisation_id?: string | null;
  organisation_id_data?: OrgRow | null;
  kind?: string | null;
  area?: number | null;
  people?: number | null;
  note?: string | null;
  status?: string | null;
  stand_no?: string | null;
  reply?: string | null;
  asked_by_name?: string | null;
  asked_at?: string | null;
  decided_at?: string | null;
  decided_by_name?: string | null;
};

const TABLE = "exhibition";
const ENTRIES = "exhibition_entry";
const CODE = /^EV-\d{1,9}$/;
const ENTRY_CODE = /^ER-\d{1,9}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const actor = (me: Me) => me.user.name || me.user.email;
const statusOf = (r: Row): ExhibitionStatus => EXHIBITION_STATUSES.find((s) => s === r.status) ?? "draft";
const entryStatus = (r: EntryRow): EntryStatus => ENTRY_STATUSES.find((s) => s === r.status) ?? "cancelled";
const dayOf = (v: string | null | undefined) => (v && isDay(v) ? v : "");
const count = (v: number | null | undefined) => (typeof v === "number" && v > 0 ? Math.floor(v) : 0);
const holdsStand = (r: EntryRow) => r.kind === "stand" && entryStatus(r) === "confirmed";

function sessionsOf(raw: string | null | undefined): Session[] {
  try {
    const v: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(v)) return [];
    return v.flatMap((s): Session[] => {
      const x = s as Partial<Record<keyof Session, unknown>> | null;
      if (!x || typeof x.title !== "string" || !x.title) return [];
      return [{ day: typeof x.day === "string" ? dayOf(x.day) : "", time: typeof x.time === "string" && TIME.test(x.time) ? x.time : "", title: x.title, speaker: typeof x.speaker === "string" ? x.speaker : "" }];
    });
  } catch {
    return [];
  }
}

function aboutOf(r: Row): Texts<string> {
  const out: Texts<string> = {};
  for (const lang of CONTENT_LANGS) {
    const v = r[`about_${lang}`];
    if (v) out[lang] = v;
  }
  return out;
}

/** What the screens may know of an entry; whose it is only for staff. */
function toEntry(r: EntryRow, forStaff: boolean): Entry {
  const org = r.organisation_id_data;
  return {
    code: r.code ?? "",
    kind: r.kind === "guest" ? "guest" : "stand",
    area: count(r.area),
    people: count(r.people),
    note: r.note ?? "",
    status: entryStatus(r),
    standNo: r.stand_no ?? "",
    reply: r.reply ?? "",
    askedBy: r.asked_by_name ?? "",
    askedAt: iso(r.asked_at),
    decidedAt: iso(r.decided_at),
    decidedBy: r.decided_by_name ?? "",
    ...(forStaff ? { company: { code: org?.code ?? "", name: org?.name ?? "", kind: org?.kind === "buyer" ? ("buyer" as const) : ("maker" as const), country: org?.country ?? "" } } : {}),
  };
}

function toExhibition(r: Row, of: { exhibitors: number; saved: boolean; mine: EntryRow | null; entries?: EntryRow[] }): Exhibition {
  const stands = r.partner === true ? count(r.stands) : 0;
  return {
    code: r.code ?? "",
    name: r.name ?? "",
    kind: EXHIBITION_KINDS.find((k) => k === r.kind) ?? "exhibition",
    direction: r.direction ?? "",
    country: r.country ?? "",
    city: r.city ?? "",
    venue: r.venue ?? "",
    organiser: r.organiser ?? "",
    startsOn: dayOf(r.starts_on),
    endsOn: dayOf(r.ends_on),
    partner: r.partner === true,
    stands,
    standsLeft: Math.max(0, stands - of.exhibitors),
    exhibitors: of.exhibitors,
    url: r.url ?? "",
    about: aboutOf(r),
    programme: sessionsOf(r.programme),
    status: statusOf(r),
    saved: of.saved,
    mine: of.mine ? toEntry(of.mine, false) : null,
    ...(of.entries
      ? {
          // What waits for a manager first, the longest wait on top; then the newest.
          entries: [...of.entries]
            .sort((a, b) => Number(entryStatus(b) === "requested") - Number(entryStatus(a) === "requested") || (entryStatus(a) === "requested" ? (a.asked_at ?? "").localeCompare(b.asked_at ?? "") : (b.asked_at ?? "").localeCompare(a.asked_at ?? "")))
            .map((e) => toEntry(e, true)),
          createdAt: iso(r.created_at),
          addedBy: r.added_by_name ?? "",
          changedBy: r.changed_by_name ?? "",
        }
      : {}),
  };
}

const staffOnly = (me: Me) => {
  if (me.role !== "admin") throw fail("forbidden", 403);
};

/** The company of a manufacturer's or a buyer's user. */
function companyOf(me: Me, kind?: "maker" | "buyer"): string {
  if (me.role === "admin" || !me.org || me.org.kind !== me.role || (kind && me.role !== kind)) throw fail("forbidden", 403);
  return me.org.id;
}

const byStart = (a: Row, b: Row) => (a.starts_on ?? "").localeCompare(b.starts_on ?? "") || (a.name ?? "").localeCompare(b.name ?? "");

/* ---------- reading ---------- */

/**
 * The calendar, by start day. For B2Tex staff every event with its entries;
 * for a reader the published and the cancelled ones with their own entry.
 */
export async function listExhibitions(me: Me): Promise<Exhibition[]> {
  if (me.role === "admin") {
    const [rows, entries] = await Promise.all([ucode.listAll<Row>(TABLE), ucode.listAll<EntryRow>(ENTRIES)]);
    const byEvent = new Map<string, EntryRow[]>();
    for (const e of entries) if (e.exhibition_id) byEvent.set(e.exhibition_id, [...(byEvent.get(e.exhibition_id) ?? []), e]);
    return rows.sort(byStart).map((r) => {
      const own = byEvent.get(r.guid) ?? [];
      return toExhibition(r, { exhibitors: own.filter(holdsStand).length, saved: false, mine: null, entries: own });
    });
  }
  const orgId = companyOf(me);
  const [rows, stands, own, marks] = await Promise.all([
    ucode.listAll<Row>(TABLE, { status: ["published", "cancelled"] }),
    ucode.listAll<EntryRow>(ENTRIES, { kind: ["stand"], status: ["confirmed"] }),
    ucode.listAll<EntryRow>(ENTRIES, { organisation_id: [orgId] }),
    marksOf(me.user.id),
  ]);
  const exhibitors = new Map<string, number>();
  for (const e of stands) if (e.exhibition_id) exhibitors.set(e.exhibition_id, (exhibitors.get(e.exhibition_id) ?? 0) + 1);
  return rows.sort(byStart).map((r) => toExhibition(r, { exhibitors: exhibitors.get(r.guid) ?? 0, saved: marks.exhibition_saved.has(r.code ?? ""), mine: own.find((e) => e.exhibition_id === r.guid) ?? null }));
}

/** The stand requests that wait for a manager, on events that still take them. */
export async function standsWaiting(): Promise<number> {
  const day = today();
  const rows = await ucode.listAll<EntryRow>(ENTRIES, { kind: ["stand"], status: ["requested"] });
  return rows.filter((r) => r.exhibition_id_data && takesEntries({ status: statusOf(r.exhibition_id_data), partner: r.exhibition_id_data.partner === true, endsOn: dayOf(r.exhibition_id_data.ends_on) }, day)).length;
}

/** An event this user may see. Anything else does not exist for them. */
async function findRow(me: Me, code: string): Promise<Row> {
  if (!CODE.test(code)) throw notFound();
  const row = (await ucode.list<Row>(TABLE, { code: [code] }, 1))[0];
  if (!row || (me.role !== "admin" && statusOf(row) === "draft")) throw notFound();
  return row;
}

/** One change at a time per event, on the row as it is then. */
const oneAtATime = <T>(row: Row, work: (fresh: Row) => Promise<T>) =>
  inOrder(`exhibition:${row.guid}`, async () => {
    const fresh = (await ucode.list<Row>(TABLE, { guid: [row.guid] }, 1))[0];
    if (!fresh) throw notFound();
    return work(fresh);
  });

const entriesOf = (row: Row) => ucode.listAll<EntryRow>(ENTRIES, { exhibition_id: [row.guid] });

/* ---------- the editor's side ---------- */

/** A web address typed by a person, as a full address; "" when empty. */
function webAddress(raw: unknown): string {
  const v = text(raw, 300);
  if (!v) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if ((url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") && !url.username && !url.password) return url.toString();
  } catch {
    // not an address: refused below
  }
  throw fail("invalid_website");
}

/** The programme from the form, checked, in the order it runs. */
function sessions(raw: unknown): Session[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) throw fail("invalid_rows");
  if (raw.length > EXHIBITION_RULES.sessions) throw fail("too_many_rows");
  return raw
    .map((s): Session => {
      const x = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
      const day = text(x.day, 10);
      const time = text(x.time, 5);
      const title = text(x.title, EXHIBITION_RULES.sessionTitle);
      if (!isDay(day)) throw fail("invalid_date");
      if (time && !TIME.test(time)) throw fail("invalid_time");
      if (!title) throw fail("session_title_required");
      return { day, time, title, speaker: text(x.speaker, EXHIBITION_RULES.speaker) };
    })
    .sort((a, b) => a.day.localeCompare(b.day) || (a.time || "99").localeCompare(b.time || "99"));
}

/** The event's details from the form, checked: the columns to write. */
function details(input: Record<string, unknown>) {
  const name = text(input.name, EXHIBITION_RULES.name);
  if (!name) throw fail("name_required");
  const country = text(input.country, EXHIBITION_RULES.place);
  if (!country) throw fail("country_required");
  const city = text(input.city, EXHIBITION_RULES.place);
  if (!city) throw fail("city_required");
  const startsOn = text(input.startsOn, 10);
  const endsOn = text(input.endsOn, 10);
  if (!isDay(startsOn) || !isDay(endsOn)) throw fail("invalid_date");
  if (startsOn > endsOn) throw fail("event_dates_order");
  if (daysBetween(startsOn, endsOn) >= EXHIBITION_RULES.maxDays) throw fail("event_too_long");
  const partner = input.partner === true;
  const stands = partner ? int(input.stands ?? 0, 0, EXHIBITION_RULES.maxStands) : 0;
  if (stands === null) throw fail("invalid_stands");
  const about = input.about && typeof input.about === "object" && !Array.isArray(input.about) ? (input.about as Record<string, unknown>) : {};
  return {
    name,
    kind: oneOf(input.kind, EXHIBITION_KINDS) ?? "exhibition",
    direction: EXHIBITION_DIRECTIONS.find((d) => d === input.direction) ?? EXHIBITION_DIRECTIONS[0],
    country,
    city,
    venue: text(input.venue, EXHIBITION_RULES.venue),
    organiser: text(input.organiser, EXHIBITION_RULES.organiser),
    starts_on: startsOn,
    ends_on: endsOn,
    partner,
    stands,
    url: webAddress(input.url),
    about_en: text(about.en, EXHIBITION_RULES.about),
    about_ru: text(about.ru, EXHIBITION_RULES.about),
    about_uz: text(about.uz, EXHIBITION_RULES.about),
    programme: JSON.stringify(sessions(input.programme)),
  };
}

/** Staff add an event. It starts as a draft, which only staff see. */
export async function addExhibition(me: Me, input: Record<string, unknown>): Promise<string> {
  staffOnly(me);
  const created = await ucode.create<Row>(TABLE, { ...details(input), status: "draft", added_by_name: actor(me), changed_by_name: actor(me) });
  // The created row comes back without its code; read it again.
  return (await ucode.list<Row>(TABLE, { guid: [created.guid] }, 1))[0]?.code ?? "";
}

/** Staff change an event. The stands cannot go below the ones already given out. */
export async function changeExhibition(me: Me, code: string, input: Record<string, unknown>): Promise<void> {
  staffOnly(me);
  const columns = details(input);
  await oneAtATime(await findRow(me, code), async (row) => {
    const entries = await entriesOf(row);
    const given = entries.filter(holdsStand).length;
    if (columns.stands < given) throw fail("stands_below_confirmed", 409, { confirmed: given });
    // A partner event that companies already take part in stays one.
    if (!columns.partner && entries.some((e) => isActive({ status: entryStatus(e) }))) throw fail("has_entries", 409);
    await ucode.update(TABLE, row.guid, { ...columns, changed_by_name: actor(me) });
  });
}

/**
 * Staff move an event between its states.
 *   publish    a draft goes to the calendar
 *   unpublish  a published event nobody takes part in becomes a draft again
 *   cancel     a published event stays in the calendar, marked as cancelled
 *   restore    a cancelled event is on again
 */
export async function setExhibitionStatus(me: Me, code: string, action: "publish" | "unpublish" | "cancel" | "restore"): Promise<void> {
  staffOnly(me);
  await oneAtATime(await findRow(me, code), async (row) => {
    const status = statusOf(row);
    const from: ExhibitionStatus = action === "publish" ? "draft" : action === "restore" ? "cancelled" : "published";
    if (status !== from) throw fail("already_done", 409);
    if (action === "unpublish" && (await entriesOf(row)).some((e) => isActive({ status: entryStatus(e) }))) throw fail("has_entries", 409);
    await ucode.update(TABLE, row.guid, { status: action === "unpublish" ? "draft" : action === "cancel" ? "cancelled" : "published", changed_by_name: actor(me) });
  });
}

/** Staff delete an event nobody takes part in, with what is left of its entries and every user's mark on it. */
export async function removeExhibition(me: Me, code: string): Promise<void> {
  staffOnly(me);
  await oneAtATime(await findRow(me, code), async (row) => {
    const entries = await entriesOf(row);
    if (entries.some((e) => isActive({ status: entryStatus(e) }))) throw fail("has_entries", 409);
    for (const e of entries) await ucode.remove(ENTRIES, e.guid);
    await ucode.remove(TABLE, row.guid);
    await dropMarksOn(code);
  });
}

/**
 * A manager decides on a manufacturer's stand.
 *   confirm  a waiting request gets a stand (and its number, when there is one)
 *   decline  a waiting request is refused, or a confirmed stand is taken back; with a note the company reads
 */
export async function decideStand(me: Me, code: string, input: Record<string, unknown>): Promise<void> {
  staffOnly(me);
  const entryCode = text(input.entry, 20);
  const decision = oneOf(input.decision, ["confirm", "decline"] as const);
  if (!ENTRY_CODE.test(entryCode) || !decision) throw fail("invalid_action");
  const note = text(input.note, EXHIBITION_RULES.note);
  if (decision === "decline" && !note) throw fail("comment_required");
  await oneAtATime(await findRow(me, code), async (row) => {
    const entries = await entriesOf(row);
    const entry = entries.find((e) => e.code === entryCode && e.kind === "stand");
    if (!entry) throw notFound();
    const status = entryStatus(entry);
    const decided = { reply: note, decided_at: new Date().toISOString(), decided_by_name: actor(me) };
    if (decision === "decline") {
      if (!isActive({ status })) throw fail("already_done", 409);
      await ucode.update(ENTRIES, entry.guid, { status: "declined", stand_no: "", ...decided });
      return;
    }
    if (status !== "requested") throw fail("already_done", 409);
    if (entries.filter(holdsStand).length >= count(row.stands)) throw fail("no_stands_left", 409);
    await ucode.update(ENTRIES, entry.guid, { status: "confirmed", stand_no: text(input.standNo, EXHIBITION_RULES.standNo), ...decided });
  });
}

/* ---------- a company's side ---------- */

/** Refuses an event that takes no entries: not a partner event, cancelled, or over. */
function mustTakeEntries(row: Row) {
  if (!takesEntries({ status: statusOf(row), partner: row.partner === true, endsOn: dayOf(row.ends_on) }, today())) throw fail("event_closed", 409);
}

/** Writes the company's entry: its one row for this event, reused once an earlier one was declined or cancelled. */
async function writeEntry(row: Row, entries: EntryRow[], orgId: string, columns: Record<string, unknown>) {
  const mine = entries.find((e) => e.organisation_id === orgId);
  if (mine && isActive({ status: entryStatus(mine) })) throw fail("already_asked", 409);
  const fresh = { ...columns, stand_no: "", reply: "", asked_at: new Date().toISOString(), decided_by_name: "" };
  if (mine) await ucode.update(ENTRIES, mine.guid, fresh);
  else await ucode.create(ENTRIES, { exhibition_id: row.guid, organisation_id: orgId, ...fresh });
}

/** A manufacturer asks for a stand on a partner event. A B2Tex manager confirms or declines it. */
export async function askStand(me: Me, code: string, input: Record<string, unknown>): Promise<void> {
  const orgId = companyOf(me, "maker");
  const area = STAND_AREAS.find((a) => a === Number(input.area));
  if (!area) throw fail("invalid_area");
  const note = text(input.note, EXHIBITION_RULES.note);
  await oneAtATime(await findRow(me, code), async (row) => {
    mustTakeEntries(row);
    const entries = await entriesOf(row);
    if (entries.filter(holdsStand).length >= count(row.stands)) throw fail("no_stands_left", 409);
    await writeEntry(row, entries, orgId, { kind: "stand", area, people: 0, note, status: "requested", asked_by_name: actor(me) });
  });
}

/** A buyer registers as a guest of a partner event. It counts at once. */
export async function registerGuest(me: Me, code: string, input: Record<string, unknown>): Promise<void> {
  const orgId = companyOf(me, "buyer");
  const people = int(input.people ?? 1, 1, EXHIBITION_RULES.maxPeople);
  if (people === null) throw fail("invalid_people");
  const note = text(input.note, EXHIBITION_RULES.note);
  await oneAtATime(await findRow(me, code), async (row) => {
    mustTakeEntries(row);
    await writeEntry(row, await entriesOf(row), orgId, { kind: "guest", area: 0, people, note, status: "confirmed", asked_by_name: actor(me) });
  });
}

/** A company takes its stand request or its registration back. A confirmed stand becomes free again. */
export async function cancelEntry(me: Me, code: string): Promise<void> {
  const orgId = companyOf(me);
  await oneAtATime(await findRow(me, code), async (row) => {
    const mine = (await entriesOf(row)).find((e) => e.organisation_id === orgId);
    if (!mine || !isActive({ status: entryStatus(mine) })) throw fail("already_done", 409);
    await ucode.update(ENTRIES, mine.guid, { status: "cancelled" });
  });
}

/** A reader saves an event to "My exhibitions" or drops it from there. */
export async function saveExhibition(me: Me, code: string, on: boolean): Promise<void> {
  companyOf(me);
  await findRow(me, code);
  await setMark(me.user.id, "exhibition_saved", code, on);
}
