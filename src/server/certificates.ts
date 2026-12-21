/**
 * A manufacturer's certificates: the factory's own list (Maker → My
 * certificates), the moderator's check (Admin → Certificates), and what the
 * rest of the portal reads of them.
 *
 * ucode table `certificate`: one row per certificate, linked to the factory,
 * with its file stored encrypted like every upload (see files.ts). The file is
 * for the factory's own people and B2Tex staff; buyers never get it.
 *
 * The confirmed rows are the certificate list of the factory's passport
 * (sections.ts), and the valid ones among them are what the catalog shows and
 * what a tender that asks for a certificate counts (factories.ts, tenders.ts).
 * Nothing is copied anywhere: every reader asks this table.
 *
 * ucode has no transactions, so whatever changes one certificate runs one at a
 * time per certificate (queue.ts), and a moderator's decision names the version
 * it saw (`sentAt`), so a certificate taken back, changed and sent again while
 * the moderator was reading is not confirmed unseen.
 */
import "server-only";
import {
  CERTIFICATE_RULES,
  CERTIFICATE_STATUSES,
  EVENT_NAME,
  hasExpired,
  isValid,
  missingToSend,
  needingAttention,
  stateOf,
  type Certificate,
  type CertificateEvent,
  type CertificateEventKind,
  type CertificateStatus,
} from "@/data/certificates";
import { isDay } from "@/data/orders";
import type { SectionRow } from "@/data/passport";
import type { Me } from "@/data/types";
import { fail, notFound, text } from "./api";
import { readDocument, readEncrypted, storeEncrypted, type Download } from "./files";
import { iso, type OrgRow } from "./orgs";
import { inOrder } from "./queue";
import { fieldOf, fileOf } from "./upload";
import { storage, ucode, type StoredFile } from "./ucode";

type Row = {
  guid: string;
  code?: string | null;
  organisation_id?: string | null;
  organisation_id_data?: OrgRow | null;
  name?: string | null;
  number?: string | null;
  issuer?: string | null;
  site?: string | null;
  issued_on?: string | null;
  expires_on?: string | null;
  registry_url?: string | null;
  status?: string | null;
  note?: string | null;
  file_name?: string | null;
  mime?: string | null;
  size?: number | null;
  storage_id?: string | null;
  storage_name?: string | null;
  storage_link?: string | null;
  added_by_name?: string | null;
  sent_at?: string | null;
  decided_at?: string | null;
  decided_by_name?: string | null;
  history?: string | null;
  created_at?: string | null;
};

const TABLE = "certificate";
const CODE = /^CF-\d{1,9}$/;
/** A certificate is a scan or a PDF, never an office file. */
const FILE_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const HISTORY_MAX = 60;

const actor = (me: Me) => me.user.name || me.user.email;
const statusOf = (r: Row): CertificateStatus => CERTIFICATE_STATUSES.find((s) => s === r.status) ?? "draft";
const dayOf = (v: string | null | undefined) => (v && isDay(v) ? v : "");

function historyOf(raw: string | null | undefined): CertificateEvent[] {
  try {
    const v: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(v)) return [];
    return v.flatMap((e): CertificateEvent[] => {
      const x = e as Partial<Record<keyof CertificateEvent, unknown>> | null;
      if (!x || typeof x.what !== "string" || !(x.what in EVENT_NAME)) return [];
      return [{ at: typeof x.at === "string" ? x.at : "", what: x.what as CertificateEventKind, by: typeof x.by === "string" ? x.by : "", note: typeof x.note === "string" ? x.note : "" }];
    });
  } catch {
    return [];
  }
}

/** The history with one more line, as the JSON string the column holds. */
const withEvent = (r: Row, what: CertificateEventKind, by: string, note = "") =>
  JSON.stringify([...historyOf(r.history), { at: new Date().toISOString(), what, by, note }].slice(-HISTORY_MAX));

/** What the screens may know: never where the file is stored. */
function toCertificate(r: Row, forStaff: boolean): Certificate {
  const status = statusOf(r);
  return {
    code: r.code ?? "",
    name: r.name ?? "",
    number: r.number ?? "",
    issuer: r.issuer ?? "",
    site: r.site ?? "",
    issuedOn: dayOf(r.issued_on),
    expiresOn: dayOf(r.expires_on),
    registryUrl: r.registry_url ?? "",
    status,
    note: status === "returned" ? (r.note ?? "") : "",
    file: r.storage_link ? { name: r.file_name ?? "", mime: r.mime ?? "", size: typeof r.size === "number" ? r.size : 0 } : null,
    addedBy: r.added_by_name ?? "",
    createdAt: iso(r.created_at),
    sentAt: iso(r.sent_at),
    decidedAt: iso(r.decided_at),
    decidedBy: r.decided_by_name ?? "",
    history: historyOf(r.history),
    ...(forStaff ? { factory: { code: r.organisation_id_data?.code ?? "", name: r.organisation_id_data?.name ?? "" } } : {}),
  };
}

const makerOrg = (me: Me) => {
  if (me.role !== "maker" || !me.org || me.org.kind !== "maker") throw fail("forbidden", 403);
  return me.org.id;
};

const rowsOf = (orgId: string) => ucode.list<Row>(TABLE, { organisation_id: [orgId] }, 200);

/* ---------- what the rest of the portal reads ---------- */

/**
 * The certificate list of a factory's passport: every certificate B2Tex has
 * confirmed, the expired ones too (the passport marks them). In the shape of a
 * passport list (see SECTIONS.certs in @/data/passport).
 */
export async function passportCertificates(orgId: string): Promise<SectionRow[]> {
  const rows = (await ucode.list<Row>(TABLE, { organisation_id: [orgId], status: ["confirmed"] }, 200)).filter((r) => r.name);
  return rows
    .map((r) => ({ id: r.code ?? r.guid.slice(0, 12), name: r.name ?? "", no: r.number ?? "", org: r.issuer ?? "", until: dayOf(r.expires_on) }))
    .sort((a, b) => a.name.localeCompare(b.name) || b.until.localeCompare(a.until));
}

const validNames = (rows: Row[]) => [...new Set(rows.filter((r) => isValid({ status: statusOf(r), expiresOn: dayOf(r.expires_on) })).flatMap((r) => (r.name?.trim() ? [r.name.trim()] : [])))].sort((a, b) => a.localeCompare(b));

/** Names of a factory's valid certificates: confirmed by B2Tex and not past their last day. */
export const validCertificatesOf = async (orgId: string): Promise<string[]> => validNames(await ucode.list<Row>(TABLE, { organisation_id: [orgId], status: ["confirmed"] }, 200));

/** The same for every factory at once (the catalog and the map): factory id → names. */
export async function validCertificatesByFactory(): Promise<Map<string, string[]>> {
  const byOrg = new Map<string, Row[]>();
  for (const r of await ucode.listAll<Row>(TABLE, { status: ["confirmed"] })) {
    if (!r.organisation_id) continue;
    byOrg.set(r.organisation_id, [...(byOrg.get(r.organisation_id) ?? []), r]);
  }
  return new Map([...byOrg].map(([id, rows]) => [id, validNames(rows)]));
}

/** A valid certificate with everything the buyer's Certificate base may show of it (factories.ts decides what it does show). */
export interface ValidCertificate {
  name: string;
  number: string;
  issuer: string;
  expiresOn: string;
  state: "confirmed" | "expiring";
  checkedOn: string;
}

/** Every factory's valid certificates: factory id → certificates, by name. */
export async function validCertificatesInFull(): Promise<Map<string, ValidCertificate[]>> {
  const out = new Map<string, ValidCertificate[]>();
  for (const r of await ucode.listAll<Row>(TABLE, { status: ["confirmed"] })) {
    const expiresOn = dayOf(r.expires_on);
    const state = stateOf({ status: "confirmed", expiresOn });
    const name = r.name?.trim() ?? "";
    if (!r.organisation_id || !name || (state !== "confirmed" && state !== "expiring")) continue;
    out.set(r.organisation_id, [...(out.get(r.organisation_id) ?? []), { name, number: r.number ?? "", issuer: r.issuer ?? "", expiresOn, state, checkedOn: iso(r.decided_at).slice(0, 10) }]);
  }
  for (const list of out.values()) list.sort((a, b) => a.name.localeCompare(b.name) || b.expiresOn.localeCompare(a.expiresOn));
  return out;
}

/* ---------- reading ---------- */

const newestFirst = (a: Row, b: Row) => (b.created_at ?? "").localeCompare(a.created_at ?? "");

/**
 * A factory's own certificates; for B2Tex staff every certificate a factory
 * has sent (a draft is the factory's own business until it is sent).
 */
export async function listCertificates(me: Me): Promise<Certificate[]> {
  if (me.role === "admin") {
    const rows = (await ucode.listAll<Row>(TABLE)).filter((r) => statusOf(r) !== "draft" && r.organisation_id_data?.kind === "maker");
    // What waits for a moderator first, the longest wait on top.
    const waiting = rows.filter((r) => statusOf(r) === "pending").sort((a, b) => (a.sent_at ?? "").localeCompare(b.sent_at ?? ""));
    return [...waiting, ...rows.filter((r) => statusOf(r) !== "pending").sort(newestFirst)].map((r) => toCertificate(r, true));
  }
  return (await rowsOf(makerOrg(me))).sort(newestFirst).map((r) => toCertificate(r, false));
}

/** How many certificates wait for this user: for staff the ones to check, for a factory the ones to correct or renew. */
export async function certificatesWaiting(me: Me): Promise<number> {
  if (me.role === "admin") return (await ucode.listAll<Row>(TABLE, { status: ["pending"] })).length;
  if (me.role !== "maker" || !me.org || me.org.kind !== "maker") return 0;
  return needingAttention((await rowsOf(me.org.id)).map((r) => toCertificate(r, false))).length;
}

/** A certificate this user may see. Anything else does not exist for them. */
async function findRow(me: Me, code: string): Promise<Row> {
  if (!CODE.test(code)) throw notFound();
  const row = (await ucode.list<Row>(TABLE, { code: [code] }, 1))[0];
  if (!row) throw notFound();
  if (me.role === "admin" ? statusOf(row) === "draft" : me.role !== "maker" || !me.org || row.organisation_id !== me.org.id) throw notFound();
  return row;
}

/** The file of a certificate, decrypted, for the factory's own people and B2Tex staff. */
export async function openCertificateFile(me: Me, code: string): Promise<Download> {
  const row = await findRow(me, code);
  if (!row.storage_link) throw notFound();
  return { bytes: await readEncrypted(row.storage_link), mime: row.mime || "application/octet-stream", name: row.file_name ?? "" };
}

/* ---------- the factory's side ---------- */

/** A web address typed by a person, as a full address; "" when empty. */
function webAddress(raw: string): string {
  const v = raw.trim().slice(0, 300);
  if (!v) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if ((url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") && !url.username && !url.password) return url.toString();
  } catch {
    // not an address: refused below
  }
  throw fail("invalid_link");
}

function dayField(form: FormData, field: string): string {
  const v = fieldOf(form, field).trim();
  if (v && !isDay(v)) throw fail("invalid_date", 400, { field });
  return v;
}

/** The details from the form, checked. */
function details(form: FormData) {
  const name = text(fieldOf(form, "name"), CERTIFICATE_RULES.name);
  if (!name) throw fail("certificate_name_required");
  const issuedOn = dayField(form, "issuedOn");
  const expiresOn = dayField(form, "expiresOn");
  if (issuedOn && expiresOn && issuedOn > expiresOn) throw fail("dates_order");
  return {
    name,
    number: text(fieldOf(form, "number"), CERTIFICATE_RULES.number),
    issuer: text(fieldOf(form, "issuer"), CERTIFICATE_RULES.issuer),
    site: text(fieldOf(form, "site"), CERTIFICATE_RULES.site),
    issued_on: issuedOn,
    expires_on: expiresOn,
    registry_url: webAddress(fieldOf(form, "registryUrl")),
  };
}

/** The uploaded file of the form, checked and stored encrypted; null when the form has none. */
async function storeFile(form: FormData): Promise<{ stored: StoredFile; columns: Record<string, unknown> } | null> {
  const file = fileOf(form, "file");
  if (!file) return null;
  const doc = await readDocument(file);
  if (!FILE_TYPES.has(doc.mime)) throw fail("certificate_file_type");
  const stored = await storeEncrypted(doc.bytes);
  return { stored, columns: { file_name: doc.fileName, mime: doc.mime, size: doc.bytes.length, storage_id: stored.id, storage_name: stored.name, storage_link: stored.link } };
}

const dropBytes = (f: { id?: string | null; name?: string | null }, what: string) =>
  f.id && f.name ? storage.remove({ id: f.id, name: f.name }).catch(() => console.error(`[certificates] could not remove the stored bytes of ${what}`)) : Promise.resolve();

/** Refuses a certificate that cannot go to a moderator yet. */
function mustBeSendable(r: Row) {
  const missing = missingToSend({ number: r.number ?? "", issuer: r.issuer ?? "", file: r.storage_link ? { name: "", mime: "", size: 0 } : null });
  if (missing.length) throw fail("certificate_incomplete", 400, { missing });
  if (hasExpired({ expiresOn: dayOf(r.expires_on) })) throw fail("certificate_expired", 409);
}

/** What sending writes: the moment names the version a moderator will decide on. ucode keeps moments to the second. */
const sending = () => ({ status: "pending", note: "", sent_at: new Date().toISOString().slice(0, 19) + "Z" });

/** Two moments are the same to the second. */
const sameSecond = (a: string, b: string) => Boolean(a) && Boolean(b) && Math.floor(Date.parse(a) / 1000) === Math.floor(Date.parse(b) / 1000);

/** The factory adds a certificate: as a draft, or sent to a moderator at once (`send`). */
export async function addCertificate(me: Me, form: FormData): Promise<string> {
  const orgId = makerOrg(me);
  const columns = details(form);
  const send = fieldOf(form, "send") === "1";
  return inOrder(`certificates:${orgId}`, async () => {
    if ((await rowsOf(orgId)).length >= CERTIFICATE_RULES.max) throw fail("too_many_certificates", 409, { max: CERTIFICATE_RULES.max });
    // Checked before the file is stored: a certificate that cannot be sent leaves nothing behind.
    if (send) mustBeSendable({ guid: "", ...columns, storage_link: fileOf(form, "file") ? "new" : "" });
    const file = await storeFile(form);
    try {
      const row: Row = { guid: "", ...columns };
      const first = { ...row, history: withEvent(row, "added", actor(me)) };
      const created = await ucode.create<Row>(TABLE, {
        organisation_id: orgId,
        ...columns,
        ...(file?.columns ?? {}),
        added_by_name: actor(me),
        ...(send ? { ...sending(), history: withEvent(first, "sent", actor(me)) } : { status: "draft", note: "", history: first.history }),
      });
      // The created row comes back without its code; read it again.
      return (await ucode.list<Row>(TABLE, { guid: [created.guid] }, 1))[0]?.code ?? "";
    } catch (e) {
      // Do not leave bytes in storage that no row points to.
      if (file) await storage.remove(file.stored).catch(() => undefined);
      throw e;
    }
  });
}

/** One change at a time per certificate. */
const oneAtATime = <T>(row: Row, work: (fresh: Row) => Promise<T>) =>
  inOrder(`certificate:${row.guid}`, async () => {
    const fresh = (await ucode.list<Row>(TABLE, { guid: [row.guid] }, 1))[0];
    if (!fresh) throw notFound();
    return work(fresh);
  });

/**
 * The factory changes a certificate that is a draft or was returned: its
 * details, and its file when the form brings a new one. With `send` it goes to
 * a moderator in the same step.
 */
export async function changeCertificate(me: Me, code: string, form: FormData): Promise<void> {
  makerOrg(me);
  const found = await findRow(me, code);
  const columns = details(form);
  const send = fieldOf(form, "send") === "1";
  await oneAtATime(found, async (row) => {
    const status = statusOf(row);
    if (status !== "draft" && status !== "returned") throw fail("certificate_locked", 409);
    if (send) mustBeSendable({ ...row, ...columns, storage_link: fileOf(form, "file") ? "new" : row.storage_link });
    const file = await storeFile(form);
    try {
      const changed = { ...row, history: withEvent(row, "changed", actor(me)) };
      await ucode.update(TABLE, row.guid, {
        ...columns,
        ...(file?.columns ?? {}),
        ...(send ? { ...sending(), history: withEvent(changed, "sent", actor(me)) } : { history: changed.history }),
      });
    } catch (e) {
      if (file) await storage.remove(file.stored).catch(() => undefined);
      throw e;
    }
    // The row points at the new file now; the old bytes go.
    if (file) await dropBytes({ id: row.storage_id, name: row.storage_name }, `the replaced file of ${code}`);
  });
}

/** The factory sends a draft or a corrected certificate to a moderator. */
export async function sendCertificate(me: Me, code: string): Promise<void> {
  makerOrg(me);
  await oneAtATime(await findRow(me, code), async (row) => {
    const status = statusOf(row);
    if (status === "pending") return;
    if (status !== "draft" && status !== "returned") throw fail("certificate_locked", 409);
    mustBeSendable(row);
    await ucode.update(TABLE, row.guid, { ...sending(), history: withEvent(row, "sent", actor(me)) });
  });
}

/** The factory takes a certificate back from moderation to change it. */
export async function takeBackCertificate(me: Me, code: string): Promise<void> {
  makerOrg(me);
  await oneAtATime(await findRow(me, code), async (row) => {
    if (statusOf(row) !== "pending") throw fail("not_pending", 409);
    await ucode.update(TABLE, row.guid, { status: "draft", history: withEvent(row, "taken_back", actor(me)) });
  });
}

/** The factory removes a certificate, whatever its state. A confirmed one leaves the passport with it. */
export async function removeCertificate(me: Me, code: string): Promise<void> {
  makerOrg(me);
  await oneAtATime(await findRow(me, code), async (row) => {
    await ucode.remove(TABLE, row.guid);
    // The row first: a file left in storage is unreadable, a row without its file is a broken link.
    await dropBytes({ id: row.storage_id, name: row.storage_name }, `the file of ${code}`);
  });
}

/* ---------- the moderator's side ---------- */

/**
 * A moderator decides on a certificate.
 *   confirm   a waiting certificate becomes part of the passport; `sentAt` names the version the moderator read
 *   return    a waiting certificate goes back to the factory with a note
 *   withdraw  a confirmed certificate goes back with a note (revoked, or confirmed by mistake)
 */
export async function decideCertificate(me: Me, code: string, action: "confirm" | "return" | "withdraw", input: Record<string, unknown>): Promise<void> {
  if (me.role !== "admin") throw fail("forbidden", 403);
  const note = text(input.note, CERTIFICATE_RULES.note);
  if (action !== "confirm" && !note) throw fail("comment_required");
  await oneAtATime(await findRow(me, code), async (row) => {
    const status = statusOf(row);
    const decided = { decided_at: new Date().toISOString(), decided_by_name: actor(me) };
    if (action === "withdraw") {
      if (status !== "confirmed") throw fail("not_confirmed", 409);
      await ucode.update(TABLE, row.guid, { status: "returned", note, ...decided, history: withEvent(row, "withdrawn", actor(me), note) });
      return;
    }
    if (status !== "pending") throw fail("not_pending", 409);
    if (action === "return") {
      await ucode.update(TABLE, row.guid, { status: "returned", note, ...decided, history: withEvent(row, "returned", actor(me), note) });
      return;
    }
    // Taken back, changed and sent again since the moderator opened it: not what they read.
    if (typeof input.sentAt !== "string" || !sameSecond(iso(row.sent_at), input.sentAt)) throw fail("certificate_changed", 409);
    mustBeSendable(row);
    await ucode.update(TABLE, row.guid, { status: "confirmed", note: "", ...decided, history: withEvent(row, "confirmed", actor(me)) });
  });
}
