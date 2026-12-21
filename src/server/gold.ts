/**
 * The Gold Base: buyer contacts B2Tex keeps for audited manufacturers.
 *
 * ucode tables:
 *   gold_contact  one row per contact: what kind of buyer it is (shown to every
 *                 audited factory), and the company and how to reach it (shown
 *                 to a factory once it has opened the contact)
 *   gold_open     a factory has opened a contact; one row per factory and contact
 *
 * Who gets what is decided here, not on the screens: a factory that has not
 * opened a contact gets no company, person, email, phone or website of it at
 * all. A manufacturer that is not audited, and any buyer, gets nothing.
 *
 * Opening costs GOLD_PRICE tokens, taken from the factory's wallet in the same
 * step that records the opening (see `withWallet` in tokens.ts): a contact is
 * paid for once, and a charge whose opening could not be recorded is removed.
 */
import "server-only";
import { GOLD_FIELDS, GOLD_PRICE, GOLD_RULES, GOLD_SOURCES, type GoldContact, type GoldField, type GoldImportAnswer, type GoldOpen, type GoldSource } from "@/data/gold";
import { isDay, today } from "@/data/orders";
import type { Me } from "@/data/types";
import { HttpError, fail, notFound, oneOf, text } from "./api";
import { allow } from "./http";
import { iso, type OrgRow } from "./orgs";
import { inOrder } from "./queue";
import { withWallet } from "./tokens";
import { ucode } from "./ucode";

type Row = {
  guid: string;
  code?: string | null;
  buyer_type?: string | null;
  country?: string | null;
  looks_for?: string | null;
  volume?: string | null;
  checked_on?: string | null;
  company?: string | null;
  person?: string | null;
  title?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  shown?: boolean | null;
  source?: string | null;
  import_file?: string | null;
  note?: string | null;
  added_by_name?: string | null;
  changed_by_name?: string | null;
  created_at?: string | null;
};

type OpenRow = {
  guid: string;
  gold_contact_id?: string | null;
  organisation_id?: string | null;
  organisation_id_data?: OrgRow | null;
  user_id?: string | null;
  user_name?: string | null;
  tokens?: number | null;
  created_at?: string | null;
};

const TABLE = "gold_contact";
const OPENS = "gold_open";
const CODE = /^GB-\d{1,9}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const actor = (me: Me) => me.user.name || me.user.email;
const dayOf = (v: string | null | undefined) => (v && isDay(v) ? v : "");
const sourceOf = (r: Row): GoldSource => GOLD_SOURCES.find((s) => s === r.source) ?? "manual";

const staffOnly = (me: Me) => {
  if (me.role !== "admin") throw fail("forbidden", 403);
};

/** The factory of an audited manufacturer's user. Nobody else reads the Gold Base. */
function auditedFactory(me: Me): string {
  if (me.role !== "maker" || !me.org || me.org.kind !== "maker") throw fail("forbidden", 403);
  if (me.org.makerStatus !== "audited") throw fail("audit_required", 403);
  return me.org.id;
}

/** What every audited factory may know of a contact. */
const teaser = (r: Row) => ({ code: r.code ?? "", buyerType: r.buyer_type ?? "", country: r.country ?? "", looksFor: r.looks_for ?? "", volume: r.volume ?? "", checkedOn: dayOf(r.checked_on) });
/** The company and how to reach it. */
const reach = (r: Row) => ({ company: r.company ?? "", person: r.person ?? "", title: r.title ?? "", email: r.email ?? "", phone: r.phone ?? "", website: r.website ?? "" });
const NOTHING = { company: null, person: null, title: null, email: null, phone: null, website: null };

/** A contact for a factory: closed (no way to tell whose it is) or opened by it. */
const forFactory = (r: Row, open: OpenRow | undefined): GoldContact =>
  open ? { ...teaser(r), opened: true, ...reach(r), openedAt: iso(open.created_at), openedBy: open.user_name ?? "" } : { ...teaser(r), opened: false, ...NOTHING };

function forStaff(r: Row, opens: OpenRow[]): GoldContact {
  const list: GoldOpen[] = opens
    .map((o) => ({ factory: { code: o.organisation_id_data?.code ?? "", name: o.organisation_id_data?.name ?? "" }, by: o.user_name ?? "", at: iso(o.created_at) }))
    .sort((a, b) => b.at.localeCompare(a.at));
  return {
    ...teaser(r),
    opened: true,
    ...reach(r),
    shown: r.shown === true,
    source: sourceOf(r),
    importFile: r.import_file ?? "",
    note: r.note ?? "",
    opens: list,
    createdAt: iso(r.created_at),
    addedBy: r.added_by_name ?? "",
    changedBy: r.changed_by_name ?? "",
  };
}

/* ---------- reading ---------- */

/**
 * For B2Tex staff every contact with the factories that opened it, the newest
 * first. For an audited factory the contacts that are shown, and the ones it
 * has opened (a contact hidden later stays with those who paid for it).
 */
export async function listGold(me: Me): Promise<GoldContact[]> {
  if (me.role === "admin") {
    const [rows, opens] = await Promise.all([ucode.listAll<Row>(TABLE), ucode.listAll<OpenRow>(OPENS)]);
    const byContact = new Map<string, OpenRow[]>();
    for (const o of opens) if (o.gold_contact_id) byContact.set(o.gold_contact_id, [...(byContact.get(o.gold_contact_id) ?? []), o]);
    return rows.sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "") || (b.code ?? "").localeCompare(a.code ?? "")).map((r) => forStaff(r, byContact.get(r.guid) ?? []));
  }
  const orgId = auditedFactory(me);
  const [rows, mine] = await Promise.all([ucode.listAll<Row>(TABLE), ucode.listAll<OpenRow>(OPENS, { organisation_id: [orgId] })]);
  const open = new Map(mine.map((o) => [o.gold_contact_id ?? "", o]));
  return rows
    .filter((r) => r.shown === true || open.has(r.guid))
    .sort((a, b) => (b.checked_on ?? "").localeCompare(a.checked_on ?? "") || (a.code ?? "").localeCompare(b.code ?? ""))
    .map((r) => forFactory(r, open.get(r.guid)));
}

const findRow = async (code: string): Promise<Row> => {
  const row = CODE.test(code) ? (await ucode.list<Row>(TABLE, { code: [code] }, 1))[0] : undefined;
  if (!row) throw notFound();
  return row;
};

/** One change at a time per contact, on the row as it is then. */
const oneAtATime = <T>(row: Row, work: (fresh: Row) => Promise<T>) =>
  inOrder(`gold:${row.guid}`, async () => {
    const fresh = (await ucode.list<Row>(TABLE, { guid: [row.guid] }, 1))[0];
    if (!fresh) throw notFound();
    return work(fresh);
  });

/* ---------- a factory opens a contact ---------- */

/**
 * Opens a contact for the factory: GOLD_PRICE tokens are taken from its wallet
 * and the opening is recorded. Opening the same contact again costs nothing.
 */
export async function openContact(me: Me, code: string): Promise<void> {
  const orgId = auditedFactory(me);
  const found = await findRow(code);
  const isOpen = async () => (await ucode.list<OpenRow>(OPENS, { organisation_id: [orgId], gold_contact_id: [found.guid] }, 1)).length > 0;
  await withWallet(orgId, async (wallet) => {
    if (await isOpen()) return;
    // A hidden contact does not exist for a factory that has not opened it.
    if (found.shown !== true) throw notFound();
    if (!allow("gold:" + orgId, 30, 10 * 60_000)) throw fail("rate_limited", 429);
    // Inside the contact's own queue, so it is not deleted between the charge and the record.
    await oneAtATime(found, async (row) => {
      if (row.shown !== true) throw notFound();
      const by = { id: me.user.id, name: actor(me) };
      const charge = await wallet.take(GOLD_PRICE, { kind: "contact", ref: row.guid, subject: row.code ?? "", note: row.company ?? "", actor: by });
      try {
        await ucode.create(OPENS, { gold_contact_id: row.guid, organisation_id: orgId, user_id: by.id, user_name: by.name, tokens: GOLD_PRICE });
      } catch (e) {
        await wallet.undo(charge).catch((x) => console.error("[gold] a charge for a contact that was not opened could not be removed:", x instanceof Error ? x.message : x));
        throw e;
      }
    });
  });
}

/* ---------- the staff's side ---------- */

/** A web address typed by a person, as a full address; "" when empty. */
function webAddress(raw: string): string {
  if (!raw) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if ((url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") && !url.username && !url.password) return url.toString();
  } catch {
    // not an address: refused below
  }
  throw fail("invalid_website");
}

/** A contact's details from a form or an imported row, checked: the columns to write. */
function details(input: Record<string, unknown>) {
  const v = Object.fromEntries(GOLD_FIELDS.map(([k]) => [k, text(input[k], GOLD_RULES[k])])) as Record<GoldField, string>;
  if (!v.buyerType) throw fail("buyer_type_required");
  if (!v.country) throw fail("country_required");
  if (!v.company) throw fail("company_required");
  if (!v.email && !v.phone && !v.website) throw fail("contact_required");
  if (v.email && !EMAIL.test(v.email)) throw fail("invalid_contact_email");
  const checkedOn = text(input.checkedOn, 10);
  if (checkedOn && !isDay(checkedOn)) throw fail("invalid_date");
  return {
    buyer_type: v.buyerType,
    country: v.country,
    looks_for: v.looksFor,
    volume: v.volume,
    company: v.company,
    person: v.person,
    title: v.title,
    email: v.email,
    phone: v.phone,
    website: webAddress(v.website),
    checked_on: checkedOn || today(),
  };
}

/** Staff add a contact by hand. */
export async function addContact(me: Me, input: Record<string, unknown>): Promise<string> {
  staffOnly(me);
  const created = await ucode.create<Row>(TABLE, {
    ...details(input),
    shown: input.shown === true,
    source: oneOf(input.source, GOLD_SOURCES) ?? "manual",
    import_file: "",
    note: text(input.note, GOLD_RULES.note),
    added_by_name: actor(me),
    changed_by_name: actor(me),
  });
  // The created row comes back without its code; read it again.
  return (await ucode.list<Row>(TABLE, { guid: [created.guid] }, 1))[0]?.code ?? "";
}

/** Staff change a contact. The factories that opened it read the new details. */
export async function changeContact(me: Me, code: string, input: Record<string, unknown>): Promise<void> {
  staffOnly(me);
  const columns = details(input);
  await oneAtATime(await findRow(code), (row) =>
    ucode.update(TABLE, row.guid, { ...columns, shown: input.shown === true, source: oneOf(input.source, GOLD_SOURCES) ?? sourceOf(row), note: text(input.note, GOLD_RULES.note), changed_by_name: actor(me) })
  );
}

/** Staff show a contact to the factories, or hide it from the ones that have not opened it. */
export async function showContact(me: Me, code: string, shown: boolean): Promise<void> {
  staffOnly(me);
  await oneAtATime(await findRow(code), (row) => ucode.update(TABLE, row.guid, { shown, changed_by_name: actor(me) }));
}

/** Staff delete a contact no factory has opened. One that was paid for is hidden instead. */
export async function removeContact(me: Me, code: string): Promise<void> {
  staffOnly(me);
  await oneAtATime(await findRow(code), async (row) => {
    if ((await ucode.list<OpenRow>(OPENS, { gold_contact_id: [row.guid] }, 1)).length) throw fail("has_opens", 409);
    await ucode.remove(TABLE, row.guid);
  });
}

/**
 * Staff import contacts from a file the browser has read:
 *   { fileName, rows: [ { buyerType, country, ... } ], skipDuplicates, shown }
 * A row that is not acceptable is left out and reported with its number in the
 * file (the first row after the header is 1). With `skipDuplicates`, a row
 * whose email is already in the base, or came earlier in the file, is left out.
 */
export async function importContacts(me: Me, input: Record<string, unknown>): Promise<Omit<GoldImportAnswer, "contacts" | "price">> {
  staffOnly(me);
  const rows = Array.isArray(input.rows) ? input.rows : null;
  if (!rows || !rows.length) throw fail("import_empty");
  if (rows.length > GOLD_RULES.importRows) throw fail("import_too_large", 400, { max: GOLD_RULES.importRows });
  const fileName = text(input.fileName, GOLD_RULES.fileName);
  const skip = input.skipDuplicates !== false;
  const shown = input.shown === true;

  // One import at a time, so two of them cannot both miss each other's emails.
  return inOrder("gold-import", async () => {
    const known = new Set((await ucode.listAll<Row>(TABLE)).flatMap((r) => (r.email ? [r.email.toLowerCase()] : [])));
    const accepted: Record<string, unknown>[] = [];
    const failed: { row: number; error: string }[] = [];
    let duplicates = 0;
    rows.forEach((raw, i) => {
      try {
        const columns = details(raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {});
        const email = columns.email.toLowerCase();
        if (skip && email && known.has(email)) {
          duplicates++;
          return;
        }
        if (email) known.add(email);
        accepted.push({ ...columns, shown, source: "import", import_file: fileName, note: "", added_by_name: actor(me), changed_by_name: actor(me) });
      } catch (e) {
        if (!(e instanceof HttpError)) throw e;
        failed.push({ row: i + 1, error: e.code });
      }
    });
    // A few at a time: ucode takes one row per call.
    let added = 0;
    for (let i = 0; i < accepted.length; i += 6) {
      const done = await Promise.allSettled(accepted.slice(i, i + 6).map((columns) => ucode.create(TABLE, columns)));
      added += done.filter((d) => d.status === "fulfilled").length;
      // Rows ucode did not take are reported, without their numbers: the file can be imported again and duplicates are skipped.
      const lost = done.filter((d) => d.status === "rejected").length;
      if (lost) failed.push({ row: 0, error: "unavailable" });
    }
    return { added, duplicates, failed: failed.slice(0, 50) };
  });
}
