/**
 * Orders and production tracking.
 *
 * An order starts from an awarded tender (the buyer company, the winning
 * factory, the quantity and the winning price) or from a request, once the
 * factory has confirmed the order the buyer placed on its offer. It holds lots
 * (one article each; the factory may split the first one). A lot passes 11 stages in order.
 * On the stage it is at, the factory fills in a report (on cutting: lays and
 * bundles), attaches photos and documents, and closes the stage. The buyer
 * then reads the report and approves it, or says what does not match; B2Tex
 * staff can verify a report on site and cancel an order.
 *
 * When the buyer says something does not match, B2Tex steps in: staff write to
 * both sides on the discrepancy, can settle it with their decision, and can
 * move the planned end of an open stage to the date the sides agreed on. When
 * every lot has passed its last stage, the buyer rates the order once, 1 to 5;
 * the factory and B2Tex read the rating, other buyers get the factory's average.
 *
 * ucode tables: `trade_order` (linked to the factory), `order_lot`,
 * `order_report` (one row per lot and stage), `order_lay`, `order_event` (the
 * change history) and `order_file` (stored encrypted like every uploaded file).
 *
 * Who sees what: the buyer company and the factory see their own orders, B2Tex
 * staff all of them. The buyer reads a stage's report, its files and its
 * history once the factory has closed the stage; of the cutting stage it sees
 * the lays the factory has confirmed, also while cutting goes on.
 *
 * ucode has no transactions. Work on one lot runs one at a time (queue.ts),
 * and closing a stage is one write to the lot's own row: that row says which
 * stages are closed, and whether a report counts as confirmed follows from it.
 */
import "server-only";
import {
  CUTTING,
  ORDER_RULES,
  RATING_NEEDS_COMMENT,
  STAGES,
  STAGE_COUNT,
  STAGE_FIELDS,
  addDays,
  daysBetween,
  isDay,
  lotProgress,
  planFrom,
  today,
  type Bundle,
  type Discrepancy,
  type EventKind,
  type Lay,
  type Lot,
  type LotDetails,
  type Order,
  type OrderDetails,
  type OrderEvent,
  type OrderFile,
  type OrderRating,
  type OrderStatus,
  type StageReport,
  type TrailEntry,
} from "@/data/orders";
import type { Me } from "@/data/types";
import { HttpError, fail, int, notFound, text } from "./api";
import { readDocument, readEncrypted, storeEncrypted, type Download } from "./files";
import { allow } from "./http";
import { getOrg, iso, toCompany, type OrgRow } from "./orgs";
import { inOrder } from "./queue";
import { storage, ucode } from "./ucode";

type OrderRow = {
  guid: string;
  code?: string | null;
  /** The factory. */
  organisation_id?: string | null;
  organisation_id_data?: OrgRow | null;
  title?: string | null;
  buyer_org_id?: string | null;
  buyer_org_code?: string | null;
  buyer_org_name?: string | null;
  buyer_country?: string | null;
  source?: string | null;
  source_id?: string | null;
  source_code?: string | null;
  incoterms?: string | null;
  payment?: string | null;
  status?: string | null;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  rating?: number | null;
  rating_comment?: string | null;
  rated_at?: string | null;
  rated_by_name?: string | null;
  created_at?: string | null;
};

type LotRow = {
  guid: string;
  code?: string | null;
  trade_order_id?: string | null;
  name?: string | null;
  article?: string | null;
  colours?: string | null;
  quantity?: number | null;
  unit_price?: string | null;
  current_stage?: number | null;
  plan?: string | null;
  fact?: string | null;
  created_at?: string | null;
};

type ReportRow = {
  guid: string;
  order_lot_id?: string | null;
  order_id?: string | null;
  stage?: number | null;
  level?: number | null;
  data?: string | null;
  note?: string | null;
  entered_by_name?: string | null;
  entered_at?: string | null;
  confirmed_by_name?: string | null;
  confirmed_at?: string | null;
  approved_by_name?: string | null;
  approved_at?: string | null;
  verified_by_name?: string | null;
  verified_at?: string | null;
  discrepancy?: string | null;
  created_at?: string | null;
};

type LayRow = {
  guid: string;
  order_lot_id?: string | null;
  no?: number | null;
  cut_date?: string | null;
  batch?: string | null;
  colour?: string | null;
  width?: string | null;
  length?: string | null;
  layers?: number | null;
  fabric_kg?: string | null;
  sizes?: string | null;
  pieces?: number | null;
  waste?: string | null;
  bundles?: string | null;
  status?: string | null;
  entered_by_name?: string | null;
  entered_at?: string | null;
  confirmed_by_name?: string | null;
  confirmed_at?: string | null;
};

type EventRow = {
  guid: string;
  lot_code?: string | null;
  kind?: string | null;
  stage?: number | null;
  old_value?: string | null;
  new_value?: string | null;
  reason?: string | null;
  side?: string | null;
  author_name?: string | null;
  at?: string | null;
  created_at?: string | null;
};

type FileRow = {
  guid: string;
  trade_order_id?: string | null;
  lot_id?: string | null;
  stage?: number | null;
  side?: string | null;
  file_name?: string | null;
  mime?: string | null;
  size?: number | null;
  storage_id?: string | null;
  storage_name?: string | null;
  storage_link?: string | null;
  uploaded_by_name?: string | null;
  created_at?: string | null;
};

/** What this file reads of a tender and of its winning proposal (see tenders.ts). */
type TenderRow = {
  guid: string;
  code?: string | null;
  organisation_id?: string | null;
  organisation_id_data?: OrgRow | null;
  title?: string | null;
  quantity?: number | null;
  incoterms?: string | null;
  payment?: string | null;
  status?: string | null;
  buyer_org_name?: string | null;
  buyer_country?: string | null;
  winner_proposal_id?: string | null;
  award_price?: string | null;
};
type ProposalRow = { guid: string; organisation_id?: string | null; unit_price?: string | null; bulk_lead_days?: number | null; incoterms?: string | null; payment?: string | null };

/** What this file reads of a request and of the order placed on it (see requests.ts). */
type RequestRow = {
  guid: string;
  code?: string | null;
  /** The factory. */
  organisation_id?: string | null;
  buyer_org_id?: string | null;
  buyer_org_name?: string | null;
  buyer_country?: string | null;
  product?: string | null;
  incoterms?: string | null;
  payment?: string | null;
  status?: string | null;
  offer_payment?: string | null;
  order_state?: string | null;
  order_quantity?: number | null;
  order_unit_price?: string | null;
  order_lead_days?: number | null;
};

const WINDOW = 10 * 60_000;
const ORDER_CODE = /^OR-\d{1,9}$/;
const LOT_CODE = /^LOT-\d{1,9}$/;
const TENDER_CODE = /^TN-\d{1,9}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVENT_KINDS: EventKind[] = ["order_created", "stage_closed", "plan_changed", "lot_split", "approved", "discrepancy", "answered", "mediated", "resolved", "verified", "order_cancelled", "rated"];
const actor = (me: Me) => me.user.name || me.user.email;
const whole = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.trunc(v) : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const parse = (raw: string | null | undefined): unknown => {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null; // an unreadable value is shown as empty
  }
};
const byCreated = (a: { created_at?: string | null }, b: { created_at?: string | null }) => (a.created_at ?? "").localeCompare(b.created_at ?? "");

/* ---------- who is asking ---------- */

type Who = { side: "buyer" | "maker" | "staff"; orgId: string };

/** The side of an order the user is on, and their company. A factory's section opens once its capacity is confirmed, as its menu says. */
function sideOf(me: Me): Who {
  if (me.role === "admin") return { side: "staff", orgId: "" };
  if (me.role === "buyer" && me.org?.kind === "buyer") return { side: "buyer", orgId: me.org.id };
  if (me.role === "maker" && me.org?.kind === "maker") {
    if (me.org.makerStatus !== "verified" && me.org.makerStatus !== "audited") throw fail("locked", 403);
    return { side: "maker", orgId: me.org.id };
  }
  throw fail("forbidden", 403);
}

const isParty = (o: OrderRow, who: Who) => who.side === "staff" || (who.side === "buyer" ? o.buyer_org_id === who.orgId : o.organisation_id === who.orgId);

/* ---------- reading rows ---------- */

/** Rows of `table` whose `column` is one of `ids`. */
async function rowsOf<T extends { guid: string }>(table: string, column: string, ids: string[]): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 100) out.push(...(await ucode.listAll<T>(table, { [column]: ids.slice(i, i + 100) })));
  return out;
}
const lotRows = (orderIds: string[]) => rowsOf<LotRow>("order_lot", "trade_order_id", orderIds);
const reportRows = (orderIds: string[]) => rowsOf<ReportRow>("order_report", "order_id", orderIds);
const fileRows = (orderId: string) => ucode.listAll<FileRow>("order_file", { trade_order_id: [orderId] });
const layRows = (lotId: string) => ucode.listAll<LayRow>("order_lay", { order_lot_id: [lotId] });
const freshOrder = async (guid: string) => (await ucode.list<OrderRow>("trade_order", { guid: [guid] }, 1))[0];
const freshLot = async (guid: string) => (await ucode.list<LotRow>("order_lot", { guid: [guid] }, 1))[0];
const eventRows = async (orderId: string) =>
  (await ucode.listAll<EventRow>("order_event", { trade_order_id: [orderId] }))
    // ucode keeps `at` to the second; the time the row was stored settles the order within one.
    .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "") || (b.created_at ?? "").localeCompare(a.created_at ?? ""))
    .slice(0, 300);

/* ---------- shapes ---------- */

/** The stage a lot is at: 0 to 10, or 11 when every stage is closed. */
const stageOf = (l: LotRow) => Math.min(STAGE_COUNT, whole(l.current_stage));

/** One day per stage, "" where there is none. */
function days(raw: string | null | undefined): string[] {
  const v = list(parse(raw));
  return STAGES.map((_, i) => (typeof v[i] === "string" && isDay(v[i]) ? v[i] : ""));
}

/** A lot's reports by stage. There should be one row per stage; the oldest counts. */
function byStage(rows: ReportRow[]): (ReportRow | undefined)[] {
  const sorted = [...rows].sort(byCreated);
  return STAGES.map((_, i) => sorted.find((r) => whole(r.stage) === i));
}

/** A report is confirmed when its lot has moved past the stage, whatever its own row says. */
const levelOf = (r: ReportRow | undefined, stage: number, cur: number) => (stage >= cur ? 0 : Math.min(3, Math.max(1, whole(r?.level))));

function parseDiscrepancy(raw: string | null | undefined): Discrepancy | null {
  const v = record(parse(raw));
  if (!str(v.text)) return null;
  const resolvedAt = str(v.resolvedAt);
  return {
    text: str(v.text),
    by: str(v.by),
    at: str(v.at),
    answer: str(v.answer),
    answeredBy: str(v.answeredBy),
    answeredAt: str(v.answeredAt),
    staffNote: str(v.staffNote),
    staffBy: str(v.staffBy),
    staffAt: str(v.staffAt),
    resolvedAt,
    // Settled before B2Tex could settle one: by the buyer.
    resolvedBy: !resolvedAt ? "" : v.resolvedBy === "staff" ? "staff" : "buyer",
  };
}
const isOpen = (d: Discrepancy | null): d is Discrepancy => Boolean(d) && !d!.resolvedAt;

/** The stars a buyer gave, 1 to 5; 0 while the order is not rated. */
const starsOf = (o: OrderRow) => (typeof o.rating === "number" && o.rating >= 1 && o.rating <= 5 ? Math.trunc(o.rating) : 0);
const ratingOf = (o: OrderRow): OrderRating | null => (starsOf(o) ? { stars: starsOf(o), comment: o.rating_comment ?? "", by: o.rated_by_name ?? "", at: iso(o.rated_at) } : null);

function toLot(l: LotRow, reports: ReportRow[]): Lot {
  const cur = stageOf(l);
  const mine = byStage(reports.filter((r) => r.order_lot_id === l.guid));
  return {
    code: l.code ?? "",
    name: l.name ?? "",
    article: l.article ?? "",
    colours: l.colours ?? "",
    quantity: whole(l.quantity),
    unitPrice: l.unit_price ?? "",
    stage: cur,
    plan: days(l.plan),
    fact: days(l.fact).map((d, i) => (i < cur ? d : "")),
    levels: STAGES.map((_, i) => levelOf(mine[i], i, cur)),
    disputed: STAGES.map((_, i) => i).filter((i) => i < cur && isOpen(parseDiscrepancy(mine[i]?.discrepancy))),
    unheard: STAGES.map((_, i) => i).filter((i) => i < cur && isOpen(parseDiscrepancy(mine[i]?.discrepancy)) && !parseDiscrepancy(mine[i]?.discrepancy)?.staffAt),
  };
}

/**
 * How many things on an order wait for the asker. A buyer: confirmed reports it
 * has not approved, and discrepancies the factory has answered. A factory: lots
 * it has not confirmed the order for, and discrepancies it has not answered.
 * B2Tex staff: discrepancies they have not written on.
 */
function waitingFor(who: Who, lots: LotRow[], reports: ReportRow[]): number {
  let n = 0;
  for (const l of lots) {
    const cur = stageOf(l);
    const mine = byStage(reports.filter((r) => r.order_lot_id === l.guid));
    if (who.side === "maker" && cur === 0) n++;
    for (let i = 0; i < cur; i++) {
      const d = parseDiscrepancy(mine[i]?.discrepancy);
      if (who.side === "staff" ? isOpen(d) && !d.staffAt : who.side === "buyer" ? (isOpen(d) ? Boolean(d.answeredAt) : levelOf(mine[i], i, cur) === 1) : isOpen(d) && !d.answeredAt) n++;
    }
  }
  return n;
}

function toOrder(o: OrderRow, lotsOfOrder: LotRow[], reports: ReportRow[], who: Who): Order {
  const lots = lotsOfOrder.map((l) => toLot(l, reports));
  const status: OrderStatus = o.status === "cancelled" ? "cancelled" : lots.length && lots.every((l) => l.stage >= STAGE_COUNT) ? "completed" : lots.every((l) => l.stage === 0) ? "contract" : "production";
  const quantity = lots.reduce((a, l) => a + l.quantity, 0);
  const factory = o.organisation_id_data ? toCompany(o.organisation_id_data) : null;
  const rating = status === "completed" ? ratingOf(o) : null;
  return {
    code: o.code ?? "",
    title: o.title ?? "",
    status,
    buyer: { code: who.side === "staff" ? (o.buyer_org_code ?? "") : "", name: o.buyer_org_name ?? "", country: o.buyer_country ?? "" },
    factory: { code: factory?.code ?? "", name: factory?.name ?? "", city: factory?.city ?? "", region: factory?.region ?? "", makerStatus: factory?.makerStatus ?? "basic" },
    incoterms: o.incoterms ?? "",
    payment: o.payment ?? "",
    source: { kind: o.source ?? "", code: o.source_code ?? "" },
    createdAt: iso(o.created_at),
    lots,
    quantity,
    value: Math.round(lots.reduce((a, l) => a + l.quantity * (Number(l.unitPrice) || 0), 0) * 100) / 100,
    progress: quantity ? Math.round(lots.reduce((a, l) => a + lotProgress(l) * l.quantity, 0) / quantity) : 0,
    planEnd: lots.map((l) => l.plan[STAGE_COUNT - 1]).sort().pop() ?? "",
    // A completed order waits for its buyer until it is rated.
    waiting: status === "cancelled" ? 0 : waitingFor(who, lotsOfOrder, reports) + (who.side === "buyer" && status === "completed" && !rating ? 1 : 0),
    rating,
    cancelledAt: status === "cancelled" ? iso(o.cancelled_at) : "",
    cancelReason: status === "cancelled" ? (o.cancel_reason ?? "") : "",
  };
}

const fileSide = (f: FileRow): "buyer" | "maker" => (f.side === "buyer" ? "buyer" : "maker");

/** What the screens may know about a file: never where it is stored. */
const toFile = (f: FileRow, lotCode: string): OrderFile => ({
  id: f.guid,
  lot: lotCode,
  stage: whole(f.stage),
  side: fileSide(f),
  fileName: f.file_name ?? "",
  mime: f.mime ?? "",
  size: typeof f.size === "number" ? f.size : 0,
  uploadedBy: f.uploaded_by_name ?? "",
  createdAt: iso(f.created_at),
});

/** A shared document is for both sides. A stage's file is the buyer's to see once the stage is closed. */
const maySee = (f: FileRow, who: Who, lot: LotRow | undefined) => !f.lot_id || (who.side !== "buyer" ? true : Boolean(lot) && whole(f.stage) < stageOf(lot!));

const sizesIn = (raw: string | null | undefined): [string, number][] =>
  list(parse(raw))
    .map((row): [string, number] => [str(list(row)[0]), whole(list(row)[1])])
    .filter((x) => x[0] && x[1]);

const bundlesIn = (raw: string | null | undefined): Bundle[] =>
  list(parse(raw))
    .map((b) => ({ no: whole(record(b).no), size: str(record(b).size), quantity: whole(record(b).quantity), master: str(record(b).master) }))
    .filter((b) => b.no && b.quantity);

const toLay = (y: LayRow): Lay => ({
  id: y.guid,
  no: whole(y.no),
  date: y.cut_date ?? "",
  batch: y.batch ?? "",
  colour: y.colour ?? "",
  width: y.width ?? "",
  length: y.length ?? "",
  layers: whole(y.layers),
  fabricKg: y.fabric_kg ?? "",
  sizes: sizesIn(y.sizes),
  pieces: whole(y.pieces),
  waste: y.waste ?? "",
  bundles: bundlesIn(y.bundles),
  status: y.status === "ok" ? "ok" : "draft",
  enteredBy: y.entered_by_name ?? "",
  enteredAt: iso(y.entered_at),
  confirmedBy: y.status === "ok" ? (y.confirmed_by_name ?? "") : "",
  confirmedAt: y.status === "ok" ? iso(y.confirmed_at) : "",
});

function toReport(stage: number, cur: number, r: ReportRow | undefined, lays: Lay[], files: OrderFile[], who: Who): StageReport {
  const status = stage < cur ? "ok" : stage === cur ? "progress" : "locked";
  const level = levelOf(r, stage, cur);
  // Not open yet, or the factory is still filling it in: a buyer reads a report once it is confirmed.
  if (status === "locked" || (who.side === "buyer" && status !== "ok")) return { stage, status, level, hidden: status !== "locked", data: {}, note: "", trail: [], files: [], lays: status === "progress" ? lays : [], discrepancy: null };
  const given = record(parse(r?.data));
  const data: Record<string, string> = {};
  for (const f of STAGE_FIELDS[stage]) if (typeof given[f.key] === "string" && given[f.key]) data[f.key] = given[f.key] as string;
  const trail: TrailEntry[] = [];
  if (r?.entered_at) trail.push({ action: "entered", by: r.entered_by_name ?? "", at: iso(r.entered_at) });
  if (status === "ok" && r?.confirmed_at) trail.push({ action: "confirmed", by: r.confirmed_by_name ?? "", at: iso(r.confirmed_at) });
  if (status === "ok" && r?.approved_at) trail.push({ action: "approved", by: r.approved_by_name ?? "", at: iso(r.approved_at) });
  if (status === "ok" && level >= 3 && r?.verified_at) trail.push({ action: "verified", by: r.verified_by_name ?? "", at: iso(r.verified_at) });
  return { stage, status, level, hidden: false, data, note: r?.note ?? "", trail, files, lays, discrepancy: status === "ok" ? parseDiscrepancy(r?.discrepancy) : null };
}

const toEvent = (e: EventRow): OrderEvent => ({
  id: e.guid,
  kind: EVENT_KINDS.find((k) => k === e.kind) ?? "order_created",
  lot: e.lot_code ?? "",
  stage: typeof e.stage === "number" && e.stage >= 0 ? Math.trunc(e.stage) : -1,
  oldValue: e.old_value ?? "",
  newValue: e.new_value ?? "",
  reason: e.reason ?? "",
  side: e.side === "buyer" || e.side === "maker" || e.side === "staff" ? e.side : "system",
  author: e.author_name ?? "",
  at: iso(e.at ?? e.created_at),
});

/** Adds a line to an order's history. A missed line is logged and does not undo what was done. */
async function log(orderId: string, side: OrderEvent["side"], by: string, e: { kind: EventKind; lot?: string | null; stage?: number; oldValue?: string; newValue?: string; reason?: string }) {
  try {
    await ucode.create("order_event", {
      trade_order_id: orderId,
      lot_code: e.lot ?? "",
      kind: e.kind,
      stage: e.stage ?? -1,
      old_value: e.oldValue ?? "",
      new_value: e.newValue ?? "",
      reason: e.reason ?? "",
      side,
      author_name: by,
      at: new Date().toISOString(),
    });
  } catch {
    console.error(`[orders] the history of order ${orderId} missed a line (${e.kind})`);
  }
}

/* ---------- reading ---------- */

/** The asker's orders, the newest first: a buyer company's, a factory's, or all of them for B2Tex staff. */
export async function listOrders(me: Me): Promise<Order[]> {
  const who = sideOf(me);
  const rows = await ucode.listAll<OrderRow>("trade_order", who.side === "buyer" ? { buyer_org_id: [who.orgId] } : who.side === "maker" ? { organisation_id: [who.orgId] } : {});
  const ids = rows.map((o) => o.guid);
  const [lots, reports] = await Promise.all([lotRows(ids), reportRows(ids)]);
  return rows
    .map((o) =>
      toOrder(
        o,
        lots.filter((l) => l.trade_order_id === o.guid).sort(byCreated),
        reports.filter((r) => r.order_id === o.guid),
        who
      )
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** How many things wait for the asker on its orders, for the menu badge. */
export async function ordersWaiting(me: Me): Promise<number> {
  try {
    return (await listOrders(me)).reduce((a, o) => a + o.waiting, 0);
  } catch (e) {
    // The menu asks this for every user: a factory whose section is still closed has nothing waiting.
    if (e instanceof HttpError && e.code === "locked") return 0;
    throw e;
  }
}

/** Finds an order the asker may see. Someone else's order does not exist for them. */
async function load(me: Me, code: string): Promise<{ row: OrderRow; who: Who }> {
  const who = sideOf(me);
  if (!ORDER_CODE.test(code)) throw notFound();
  const row = (await ucode.list<OrderRow>("trade_order", { code: [code] }, 1))[0];
  if (!row || !isParty(row, who)) throw notFound();
  return { row, who };
}

/** A lot of this order, by its code. A lot of another order does not exist here. */
async function findLot(orderId: string, lotCode: string): Promise<LotRow> {
  if (!LOT_CODE.test(lotCode)) throw notFound();
  const lot = (await ucode.list<LotRow>("order_lot", { code: [lotCode] }, 1))[0];
  if (!lot || lot.trade_order_id !== orderId) throw notFound();
  return lot;
}

async function orderDetails(row: OrderRow, who: Who): Promise<OrderDetails> {
  const [lots, reports, files, events] = await Promise.all([lotRows([row.guid]), reportRows([row.guid]), fileRows(row.guid), eventRows(row.guid)]);
  lots.sort(byCreated);
  const lotOf = (f: FileRow) => lots.find((l) => l.guid === f.lot_id);
  return {
    order: toOrder(row, lots, reports, who),
    files: files
      .filter((f) => maySee(f, who, lotOf(f)))
      .sort(byCreated)
      .map((f) => toFile(f, lotOf(f)?.code ?? "")),
    events: events.map(toEvent),
  };
}

/** One order with its lots, the files the asker may see and its history. */
export async function getOrder(me: Me, code: string): Promise<OrderDetails> {
  const { row, who } = await load(me, code);
  return orderDetails(row, who);
}

async function lotDetails(orderId: string, lotId: string, who: Who): Promise<LotDetails> {
  const [order, lots, reports, files, events, lays] = await Promise.all([freshOrder(orderId), lotRows([orderId]), reportRows([orderId]), fileRows(orderId), eventRows(orderId), layRows(lotId)]);
  const lot = lots.find((l) => l.guid === lotId);
  if (!order || !lot) throw notFound();
  const cur = stageOf(lot);
  const mine = byStage(reports.filter((r) => r.order_lot_id === lotId));
  // A buyer sees the lays the factory has confirmed.
  const shownLays = lays
    .sort((a, b) => whole(a.no) - whole(b.no))
    .filter((y) => who.side !== "buyer" || y.status === "ok")
    .map(toLay);
  const filesOf = (stage: number) =>
    files
      .filter((f) => f.lot_id === lotId && whole(f.stage) === stage)
      .sort(byCreated)
      .map((f) => toFile(f, lot.code ?? ""));
  return {
    order: toOrder(order, lots.sort(byCreated), reports, who),
    lot: toLot(lot, reports),
    reports: STAGES.map((_, i) => toReport(i, cur, mine[i], i === CUTTING ? shownLays : [], filesOf(i), who)),
    // The history of this lot and of the order as a whole. Nothing in it is about an open report.
    events: events.filter((e) => !e.lot_code || e.lot_code === lot.code).map(toEvent),
  };
}

/** One lot with the report of each stage, as the asker may see them. */
export async function getLot(me: Me, code: string, lotCode: string): Promise<LotDetails> {
  const { row, who } = await load(me, code);
  return lotDetails(row.guid, (await findLot(row.guid, lotCode)).guid, who);
}

/* ---------- starting an order ---------- */

const ordersOfSource = async (sourceId: string) => (await ucode.list<OrderRow>("trade_order", { source_id: [sourceId] }, 20)).sort(byCreated);

/** The code of the order a tender led to, or "". */
export const orderCodeOfTender = async (tenderId: string) => (await ordersOfSource(tenderId))[0]?.code ?? "";

/** Removes an order that was started twice, with its lots and history. */
async function dropOrder(o: OrderRow) {
  for (const e of await ucode.listAll<EventRow>("order_event", { trade_order_id: [o.guid] })) await ucode.remove("order_event", e.guid);
  for (const l of await lotRows([o.guid])) await ucode.remove("order_lot", l.guid);
  await ucode.remove("trade_order", o.guid);
}

/** What an order is started with. */
type Start = {
  source: "tender" | "request";
  /** The tender or the request it comes from: its id and its code. */
  sourceId: string;
  sourceCode: string;
  factoryId: string;
  buyer: { id: string; code: string; name: string; country: string };
  title: string;
  quantity: number;
  unitPrice: string;
  /** Days from today to shipping; the plan of the 11 stages is spread over them. */
  leadDays: number;
  incoterms: string;
  payment: string;
  by: string;
};

/**
 * Writes a new order with its one lot and the first line of its history, and
 * resolves to its code. One order per source: if another server started one at
 * the same moment, the oldest stays.
 */
async function openOrder(s: Start): Promise<string> {
  const created = await ucode.create<OrderRow>("trade_order", {
    organisation_id: s.factoryId,
    title: s.title,
    buyer_org_id: s.buyer.id,
    buyer_org_code: s.buyer.code,
    buyer_org_name: s.buyer.name,
    buyer_country: s.buyer.country,
    source: s.source,
    source_id: s.sourceId,
    source_code: s.sourceCode,
    incoterms: s.incoterms,
    payment: s.payment,
    status: "active",
    created_by_name: s.by,
  });
  try {
    await ucode.create("order_lot", {
      trade_order_id: created.guid,
      name: s.title,
      article: "",
      colours: "",
      quantity: s.quantity,
      unit_price: s.unitPrice,
      current_stage: 0,
      plan: JSON.stringify(planFrom(today(), s.leadDays)), // a JSON field holds a string
      fact: JSON.stringify(STAGES.map(() => "")),
    });
  } catch (e) {
    // An order without a lot has nothing to track.
    await ucode.remove("trade_order", created.guid).catch(() => console.error(`[orders] an order without lots was left for ${s.sourceCode}`));
    throw e;
  }
  await log(created.guid, "system", s.by, { kind: "order_created", newValue: s.sourceCode });
  const all = await ordersOfSource(s.sourceId);
  for (const extra of all.slice(1)) await dropOrder(extra).catch(() => console.error(`[orders] a second order was left for ${s.sourceCode}`));
  return (await freshOrder((all[0] ?? created).guid))?.code ?? "";
}

/**
 * The order of an awarded tender; started now if there is none yet. One lot:
 * the tender's product and quantity at the winning price, planned over the
 * lead time the winner offered. Resolves to the order's code.
 */
export function orderForTender(tenderId: string, by: string): Promise<string> {
  return inOrder(`order-for:${tenderId}`, async () => {
    const had = (await ordersOfSource(tenderId))[0];
    if (had) return had.code ?? "";
    const t = (await ucode.list<TenderRow>("tender", { guid: [tenderId] }, 1))[0];
    const p = t?.status === "awarded" && t.winner_proposal_id ? (await ucode.list<ProposalRow>("tender_proposal", { guid: [t.winner_proposal_id] }, 1))[0] : undefined;
    if (!t?.organisation_id || !p?.organisation_id) throw fail("not_awarded", 409);
    const buyer = t.organisation_id_data;
    return openOrder({
      source: "tender",
      sourceId: t.guid,
      sourceCode: t.code ?? "",
      factoryId: p.organisation_id,
      buyer: { id: t.organisation_id, code: buyer?.code ?? "", name: buyer?.name ?? t.buyer_org_name ?? "", country: buyer?.country ?? t.buyer_country ?? "" },
      title: t.title ?? "",
      quantity: whole(t.quantity),
      unitPrice: t.award_price || p.unit_price || "",
      leadDays: whole(p.bulk_lead_days) || 49,
      incoterms: p.incoterms || t.incoterms || "",
      payment: p.payment || t.payment || "",
      by,
    });
  });
}

/**
 * The order of a request; started now if there is none yet. requests.ts calls
 * this when the factory confirms the order the buyer placed on its offer: one
 * lot of the request's product, with the pieces, the price a piece and the
 * days the buyer wrote. Resolves to the order's code.
 */
export function orderForRequest(requestId: string, by: string): Promise<string> {
  return inOrder(`order-for:${requestId}`, async () => {
    const had = (await ordersOfSource(requestId))[0];
    if (had) return had.code ?? "";
    const r = (await ucode.list<RequestRow>("buyer_request", { guid: [requestId] }, 1))[0];
    const quantity = whole(r?.order_quantity);
    const price = Number(r?.order_unit_price);
    // Only an order that is placed and not declined, with numbers that make one.
    if (!r?.organisation_id || !r.buyer_org_id || r.status !== "offer" || r.order_state !== "placed" || !quantity || !(price > 0)) throw fail("no_order", 409);
    const buyer = UUID.test(r.buyer_org_id) ? await getOrg(r.buyer_org_id) : null;
    return openOrder({
      source: "request",
      sourceId: r.guid,
      sourceCode: r.code ?? "",
      factoryId: r.organisation_id,
      buyer: { id: r.buyer_org_id, code: buyer?.code ?? "", name: buyer?.name ?? r.buyer_org_name ?? "", country: buyer?.country ?? r.buyer_country ?? "" },
      title: r.product ?? "",
      quantity,
      unitPrice: r.order_unit_price ?? "",
      leadDays: whole(r.order_lead_days) || 49,
      incoterms: r.incoterms ?? "",
      payment: r.offer_payment || r.payment || "",
      by,
    });
  });
}

/**
 * Starts the order of an awarded tender, for the tender's buyer, its winner or
 * B2Tex staff. Choosing the winner does this by itself; this is for a tender
 * whose order was not started then.
 */
export async function startOrder(me: Me, input: Record<string, unknown>): Promise<OrderDetails> {
  const who = sideOf(me);
  const code = text(input.tender, 20);
  if (!TENDER_CODE.test(code)) throw notFound();
  const t = (await ucode.list<TenderRow>("tender", { code: [code] }, 1))[0];
  const winner = t?.status === "awarded" && t.winner_proposal_id ? (await ucode.list<ProposalRow>("tender_proposal", { guid: [t.winner_proposal_id] }, 1))[0] : undefined;
  // Someone else's tender does not exist for the asker.
  if (!t || !(who.side === "staff" || (who.side === "buyer" ? t.organisation_id === who.orgId : winner?.organisation_id === who.orgId))) throw notFound();
  if (!winner) throw fail("not_awarded", 409);
  if (!allow("order-start:" + me.user.id, 20, WINDOW)) throw fail("rate_limited", 429);
  return getOrder(me, await orderForTender(t.guid, actor(me)));
}

/* ---------- work on a lot ---------- */

type Ctx = { order: OrderRow; lot: LotRow; cur: number; who: Who; by: string; now: string };
const lotQueue = (lotId: string) => `lot:${lotId}`;

/**
 * Runs one change of a lot for a user on one of `sides`: finds the order and
 * the lot, waits for its turn, reads both again and refuses a cancelled order.
 * Answers with the lot as it is afterwards.
 */
async function onLot(me: Me, code: string, lotCode: string, sides: Who["side"][], work: (c: Ctx) => Promise<void>): Promise<LotDetails> {
  const { row, who } = await load(me, code);
  if (!sides.includes(who.side)) throw fail("forbidden", 403);
  const lot = await findLot(row.guid, lotCode);
  if (!allow("order:" + me.user.id, 300, WINDOW)) throw fail("rate_limited", 429);
  await inOrder(lotQueue(lot.guid), async () => {
    const [order, fresh] = await Promise.all([freshOrder(row.guid), freshLot(lot.guid)]);
    if (!order || !fresh) throw notFound();
    if (order.status === "cancelled") throw fail("order_closed", 409);
    await work({ order, lot: fresh, cur: stageOf(fresh), who, by: actor(me), now: new Date().toISOString() });
  });
  return lotDetails(row.guid, lot.guid, who);
}

function stageIn(v: unknown): number {
  const stage = int(v, 0, STAGE_COUNT - 1);
  if (stage === null) throw fail("invalid_stage");
  return stage;
}
/** The factory writes on the stage a lot is at. */
function mustBeCurrent(stage: number, cur: number) {
  if (stage < cur) throw fail("stage_closed", 409);
  if (stage > cur) throw fail("stage_locked", 409);
}
/** The buyer and B2Tex decide on a report the factory has confirmed. */
function mustBeConfirmed(stage: number, cur: number) {
  if (stage >= cur) throw fail("report_not_confirmed", 409);
}

const reportsOfLot = async (lotId: string) => byStage(await ucode.listAll<ReportRow>("order_report", { order_lot_id: [lotId] }));

async function writeReport(c: Ctx, stage: number, existing: ReportRow | undefined, change: Record<string, unknown>) {
  if (existing) await ucode.update("order_report", existing.guid, change);
  else await ucode.create("order_report", { order_lot_id: c.lot.guid, order_id: c.order.guid, stage, level: 0, ...change });
}

/** The fields of a stage's report, checked, as they are stored: text values, empty ones left out. */
function reportData(stage: number, input: unknown): Record<string, string> {
  const given = record(input);
  const out: Record<string, string> = {};
  for (const f of STAGE_FIELDS[stage]) {
    const raw = given[f.key];
    const v = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
    if (!v) continue;
    const bad = () => fail("invalid_field", 400, { field: f.label });
    if (f.kind === "number") {
      const n = int(v, 0, 1_000_000_000);
      if (n === null) throw bad();
      out[f.key] = String(n);
    } else if (f.kind === "decimal") {
      const n = decimal(v);
      if (!n) throw bad();
      out[f.key] = n;
    } else if (f.kind === "date") {
      if (!isDay(v)) throw bad();
      out[f.key] = v;
    } else if (f.kind === "select") {
      if (!f.options?.includes(v)) throw bad();
      out[f.key] = v;
    } else {
      if (v.length > ORDER_RULES.valueMax) throw bad();
      out[f.key] = v;
    }
  }
  return out;
}

/** A number that may have a fraction ("88.5", "88,5"), as text; "" when it is not one or is not above zero. */
function decimal(v: unknown): string {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{1,9}([.,]\d{1,3})?$/.test(v.trim()) ? Number(v.trim().replace(",", ".")) : NaN;
  return Number.isFinite(n) && n > 0 && n < 1e9 ? String(Math.round(n * 1000) / 1000) : "";
}

/** The factory saves the report of the stage a lot is at. The buyer does not see it until the stage is closed. */
export const saveReport = (me: Me, code: string, lotCode: string, input: Record<string, unknown>) =>
  onLot(me, code, lotCode, ["maker"], async (c) => {
    const stage = stageIn(input.stage);
    mustBeCurrent(stage, c.cur);
    if (typeof input.note === "string" && input.note.trim().length > ORDER_RULES.noteMax) throw fail("invalid_field", 400, { field: "Notes" });
    const data = reportData(stage, input.data);
    await writeReport(c, stage, (await reportsOfLot(c.lot.guid))[stage], { data: JSON.stringify(data), note: text(input.note, ORDER_RULES.noteMax), entered_by_name: c.by, entered_at: c.now });
  });

/**
 * The factory confirms the report of the stage a lot is at and closes the
 * stage: the buyer can read the report, and the next stage opens. A report
 * with nothing in it cannot be confirmed; on cutting, every lay must be confirmed.
 */
export const closeStage = (me: Me, code: string, lotCode: string, input: Record<string, unknown>) =>
  onLot(me, code, lotCode, ["maker"], async (c) => {
    const stage = stageIn(input.stage);
    mustBeCurrent(stage, c.cur);
    const existing = (await reportsOfLot(c.lot.guid))[stage];
    if (stage === CUTTING) {
      const lays = await layRows(c.lot.guid);
      if (!lays.length) throw fail("report_empty");
      if (lays.some((y) => y.status !== "ok")) throw fail("lays_pending", 409);
    } else if (!Object.keys(record(parse(existing?.data))).length && !existing?.note && !(await fileRows(c.order.guid)).some((f) => f.lot_id === c.lot.guid && whole(f.stage) === stage)) {
      throw fail("report_empty");
    }
    await writeReport(c, stage, existing, { level: 1, confirmed_by_name: c.by, confirmed_at: c.now, ...(existing?.entered_at ? {} : { entered_by_name: c.by, entered_at: c.now }) });
    const fact = days(c.lot.fact);
    fact[stage] = today();
    // This one write closes the stage. Every reader takes what is closed from the lot's row.
    await ucode.update("order_lot", c.lot.guid, { current_stage: stage + 1, fact: JSON.stringify(fact) });
    await log(c.order.guid, "maker", c.by, { kind: "stage_closed", lot: c.lot.code, stage });
  });

/**
 * The factory moves the planned end of a stage that is still open, with a
 * reason both sides read. The stages after it move by the same number of days.
 * B2Tex staff can do the same, to record a date the two sides agreed on.
 */
export const changePlan = (me: Me, code: string, lotCode: string, input: Record<string, unknown>) =>
  onLot(me, code, lotCode, ["maker", "staff"], async (c) => {
    const stage = stageIn(input.stage);
    if (stage < c.cur) throw fail("stage_closed", 409);
    const date = text(input.date, 10);
    // A day that exists, within three years of today.
    if (!isDay(date) || Math.abs(daysBetween(today(), date)) > 1100) throw fail("invalid_date");
    const reason = text(input.reason, ORDER_RULES.reasonMax);
    if (!reason) throw fail("reason_required");
    const plan = days(c.lot.plan);
    const old = plan[stage];
    if (old === date) throw fail("same_date");
    const shift = old ? daysBetween(old, date) : 0;
    const next = plan.map((d, i) => (i === stage ? date : i > stage && d ? addDays(d, shift) : d));
    await ucode.update("order_lot", c.lot.guid, { plan: JSON.stringify(next) });
    await log(c.order.guid, c.who.side === "staff" ? "staff" : "maker", c.by, { kind: "plan_changed", lot: c.lot.code, stage, oldValue: old, newValue: date, reason });
  });

/** The factory names a lot, its article and its colours, while the lot is at the contract stage. */
export const editLot = (me: Me, code: string, lotCode: string, input: Record<string, unknown>) =>
  onLot(me, code, lotCode, ["maker"], async (c) => {
    if (c.cur !== 0) throw fail("stage_closed", 409);
    const name = text(input.name, 120);
    if (!name) throw fail("name_required");
    await ucode.update("order_lot", c.lot.guid, { name, article: text(input.article, 60), colours: text(input.colours, 120) });
  });

/**
 * The factory splits a lot at the contract stage: part of its pieces become a
 * new lot (another colour or article, tracked on its own) at the same price and
 * plan. The order's quantity and value stay as agreed.
 */
export const splitLot = (me: Me, code: string, lotCode: string, input: Record<string, unknown>) =>
  onLot(me, code, lotCode, ["maker"], async (c) => {
    if (c.cur !== 0) throw fail("stage_closed", 409);
    const had = whole(c.lot.quantity);
    const moved = int(input.quantity, 1, had - 1);
    if (moved === null) throw fail("invalid_quantity");
    if ((await lotRows([c.order.guid])).length >= ORDER_RULES.maxLots) throw fail("too_many_lots", 409);
    const created = await ucode.create<LotRow>("order_lot", {
      trade_order_id: c.order.guid,
      name: text(input.name, 120) || (c.lot.name ?? ""),
      article: text(input.article, 60),
      colours: text(input.colours, 120),
      quantity: moved,
      unit_price: c.lot.unit_price ?? "",
      current_stage: 0,
      plan: JSON.stringify(days(c.lot.plan)),
      fact: JSON.stringify(STAGES.map(() => "")),
    });
    try {
      await ucode.update("order_lot", c.lot.guid, { quantity: had - moved });
    } catch (e) {
      // Do not leave the pieces counted twice.
      await ucode.remove("order_lot", created.guid).catch(() => console.error(`[orders] lot ${c.lot.code} was split, but its quantity was not lowered`));
      throw e;
    }
    await log(c.order.guid, "maker", c.by, { kind: "lot_split", lot: c.lot.code, oldValue: String(had), newValue: String(had - moved) });
  });

/* ---------- cutting: lays and bundles ---------- */

async function findLay(c: Ctx, id: unknown): Promise<LayRow> {
  const lay = typeof id === "string" && UUID.test(id) ? (await ucode.list<LayRow>("order_lay", { guid: [id] }, 1))[0] : undefined;
  // A lay of another lot does not exist here.
  if (!lay || lay.order_lot_id !== c.lot.guid) throw notFound();
  return lay;
}

/** Pieces by size as typed in the form: [size, pieces] rows; empty rows are left out. */
function sizesOf(v: unknown): [string, number][] {
  const out: [string, number][] = [];
  for (const row of list(v).slice(0, ORDER_RULES.maxSizes)) {
    const size = text(list(row)[0], 12);
    const pieces = int(list(row)[1] === "" ? 0 : list(row)[1], 0, 1_000_000);
    if (pieces === null) throw fail("invalid_field", 400, { field: "Sizes" });
    if (size && pieces > 0 && !out.some((x) => x[0] === size)) out.push([size, pieces]);
  }
  return out;
}

/** The factory enters a lay: the fabric it took and the pieces it gave, by size. */
export const addLay = (me: Me, code: string, lotCode: string, input: Record<string, unknown>) =>
  onLot(me, code, lotCode, ["maker"], async (c) => {
    mustBeCurrent(CUTTING, c.cur);
    const lays = await layRows(c.lot.guid);
    if (lays.length >= ORDER_RULES.maxLays) throw fail("too_many_rows", 409);
    const date = text(input.date, 10);
    if (!isDay(date)) throw fail("invalid_date");
    const sizes = sizesOf(input.sizes);
    const pieces = sizes.reduce((a, s) => a + s[1], 0);
    if (!pieces) throw fail("invalid_quantity");
    const kg = decimal(input.fabricKg);
    if (!kg) throw fail("invalid_field", 400, { field: "Fabric weight, kg" });
    const layers = int(input.layers, 1, 10_000);
    if (layers === null) throw fail("invalid_field", 400, { field: "Layers" });
    await ucode.create("order_lay", {
      order_lot_id: c.lot.guid,
      order_id: c.order.guid,
      no: Math.max(0, ...lays.map((y) => whole(y.no))) + 1,
      cut_date: date,
      batch: text(input.batch, 60),
      colour: text(input.colour, 60),
      width: text(input.width, 40),
      length: text(input.length, 40),
      layers,
      fabric_kg: kg,
      sizes: JSON.stringify(sizes),
      pieces,
      waste: decimal(input.waste),
      bundles: "[]",
      status: "draft",
      entered_by_name: c.by,
      entered_at: c.now,
    });
  });

/**
 * The factory splits a lay into bundles of `per` pieces, size by size, and
 * names the sewing master who gets each size. Bundles are numbered through the
 * lot. Doing it again replaces the lay's bundles.
 */
export const formBundles = (me: Me, code: string, lotCode: string, input: Record<string, unknown>) =>
  onLot(me, code, lotCode, ["maker"], async (c) => {
    mustBeCurrent(CUTTING, c.cur);
    const lay = await findLay(c, input.lay);
    if (lay.status === "ok") throw fail("already_done", 409);
    const per = int(input.per, 1, 100_000);
    if (per === null) throw fail("invalid_field", 400, { field: "Pieces per bundle" });
    const masters = record(input.masters);
    const others = (await layRows(c.lot.guid)).filter((y) => y.guid !== lay.guid);
    let no = Math.max(0, ...others.flatMap((y) => bundlesIn(y.bundles).map((b) => b.no))) + 1;
    const bundles: Bundle[] = [];
    for (const [size, pieces] of sizesIn(lay.sizes)) {
      if (bundles.length + Math.ceil(pieces / per) > ORDER_RULES.maxBundles) throw fail("too_many_bundles");
      for (let left = pieces; left > 0; left -= per) bundles.push({ no: no++, size, quantity: Math.min(per, left), master: text(masters[size], 80) });
    }
    await ucode.update("order_lay", lay.guid, { bundles: JSON.stringify(bundles), bundled_by_name: c.by, bundled_at: c.now });
  });

/** The factory checks a lay with its bundles and confirms it: the buyer sees it from now on. */
export const confirmLay = (me: Me, code: string, lotCode: string, input: Record<string, unknown>) =>
  onLot(me, code, lotCode, ["maker"], async (c) => {
    mustBeCurrent(CUTTING, c.cur);
    const lay = await findLay(c, input.lay);
    if (lay.status === "ok") throw fail("already_done", 409);
    if (!bundlesIn(lay.bundles).length) throw fail("bundles_required", 409);
    await ucode.update("order_lay", lay.guid, { status: "ok", confirmed_by_name: c.by, confirmed_at: c.now });
  });

/** The factory removes a lay it has not confirmed. */
export const removeLay = (me: Me, code: string, lotCode: string, input: Record<string, unknown>) =>
  onLot(me, code, lotCode, ["maker"], async (c) => {
    mustBeCurrent(CUTTING, c.cur);
    const lay = await findLay(c, input.lay);
    if (lay.status === "ok") throw fail("already_done", 409);
    await ucode.remove("order_lay", lay.guid);
  });

/* ---------- the buyer and B2Tex on a confirmed report ---------- */

/**
 * The buyer approves a confirmed report. Approving also settles a discrepancy
 * the buyer raised on it.
 */
export const approveReport = (me: Me, code: string, lotCode: string, input: Record<string, unknown>) =>
  onLot(me, code, lotCode, ["buyer"], async (c) => {
    const stage = stageIn(input.stage);
    mustBeConfirmed(stage, c.cur);
    const existing = (await reportsOfLot(c.lot.guid))[stage];
    const level = levelOf(existing, stage, c.cur);
    const d = parseDiscrepancy(existing?.discrepancy);
    if (level >= 2 && !isOpen(d)) throw fail("already_done", 409);
    await writeReport(c, stage, existing, {
      ...(level < 2 ? { level: 2, approved_by_name: c.by, approved_at: c.now } : {}),
      ...(isOpen(d) ? { discrepancy: JSON.stringify({ ...d, resolvedAt: c.now, resolvedBy: "buyer" }) } : {}),
    });
    await log(c.order.guid, "buyer", c.by, { kind: level < 2 ? "approved" : "resolved", lot: c.lot.code, stage });
  });

/** The buyer says what does not match in a confirmed report. The factory and B2Tex read it. */
export const raiseDiscrepancy = (me: Me, code: string, lotCode: string, input: Record<string, unknown>) =>
  onLot(me, code, lotCode, ["buyer"], async (c) => {
    const stage = stageIn(input.stage);
    mustBeConfirmed(stage, c.cur);
    const body = text(input.text, ORDER_RULES.textMax);
    if (!body) throw fail("text_required");
    const d: Discrepancy = { text: body, by: c.by, at: c.now, answer: "", answeredBy: "", answeredAt: "", staffNote: "", staffBy: "", staffAt: "", resolvedAt: "", resolvedBy: "" };
    await writeReport(c, stage, (await reportsOfLot(c.lot.guid))[stage], { discrepancy: JSON.stringify(d) });
    await log(c.order.guid, "buyer", c.by, { kind: "discrepancy", lot: c.lot.code, stage, reason: body });
  });

/** The factory answers a discrepancy that is still open. Answering again replaces the answer. */
export const answerDiscrepancy = (me: Me, code: string, lotCode: string, input: Record<string, unknown>) =>
  onLot(me, code, lotCode, ["maker"], async (c) => {
    const stage = stageIn(input.stage);
    mustBeConfirmed(stage, c.cur);
    const existing = (await reportsOfLot(c.lot.guid))[stage];
    const d = parseDiscrepancy(existing?.discrepancy);
    if (!existing || !isOpen(d)) throw fail("no_discrepancy", 409);
    const body = text(input.text, ORDER_RULES.textMax);
    if (!body) throw fail("message_required");
    await ucode.update("order_report", existing.guid, { discrepancy: JSON.stringify({ ...d, answer: body, answeredBy: c.by, answeredAt: c.now }) });
    await log(c.order.guid, "maker", c.by, { kind: "answered", lot: c.lot.code, stage, reason: body });
  });

/**
 * B2Tex staff write to both sides on a discrepancy that is still open: what
 * they found out and what they ask each side to do. Writing again replaces the note.
 */
export const mediateDiscrepancy = (me: Me, code: string, lotCode: string, input: Record<string, unknown>) =>
  onLot(me, code, lotCode, ["staff"], async (c) => {
    const stage = stageIn(input.stage);
    mustBeConfirmed(stage, c.cur);
    const existing = (await reportsOfLot(c.lot.guid))[stage];
    const d = parseDiscrepancy(existing?.discrepancy);
    if (!existing || !isOpen(d)) throw fail("no_discrepancy", 409);
    const body = text(input.text, ORDER_RULES.textMax);
    if (!body) throw fail("message_required");
    await ucode.update("order_report", existing.guid, { discrepancy: JSON.stringify({ ...d, staffNote: body, staffBy: c.by, staffAt: c.now }) });
    await log(c.order.guid, "staff", c.by, { kind: "mediated", lot: c.lot.code, stage, reason: body });
  });

/**
 * B2Tex staff settle a discrepancy that is still open, with a decision both
 * sides read. The report keeps its confirmation level: settling is not the
 * buyer's approval.
 */
export const settleDiscrepancy = (me: Me, code: string, lotCode: string, input: Record<string, unknown>) =>
  onLot(me, code, lotCode, ["staff"], async (c) => {
    const stage = stageIn(input.stage);
    mustBeConfirmed(stage, c.cur);
    const existing = (await reportsOfLot(c.lot.guid))[stage];
    const d = parseDiscrepancy(existing?.discrepancy);
    if (!existing || !isOpen(d)) throw fail("no_discrepancy", 409);
    const body = text(input.text, ORDER_RULES.textMax);
    if (!body) throw fail("decision_required");
    await ucode.update("order_report", existing.guid, { discrepancy: JSON.stringify({ ...d, staffNote: body, staffBy: c.by, staffAt: c.now, resolvedAt: c.now, resolvedBy: "staff" }) });
    await log(c.order.guid, "staff", c.by, { kind: "resolved", lot: c.lot.code, stage, reason: body });
  });

/** B2Tex staff mark a confirmed report as checked on site. */
export const verifyReport = (me: Me, code: string, lotCode: string, input: Record<string, unknown>) =>
  onLot(me, code, lotCode, ["staff"], async (c) => {
    const stage = stageIn(input.stage);
    mustBeConfirmed(stage, c.cur);
    const existing = (await reportsOfLot(c.lot.guid))[stage];
    if (levelOf(existing, stage, c.cur) >= 3) throw fail("already_done", 409);
    await writeReport(c, stage, existing, { level: 3, verified_by_name: c.by, verified_at: c.now });
    await log(c.order.guid, "staff", c.by, { kind: "verified", lot: c.lot.code, stage });
  });

/* ---------- the order itself ---------- */

/** B2Tex staff cancel an order that is not finished, with a reason both sides read. Nothing more is written to it. */
export async function cancelOrder(me: Me, code: string, input: Record<string, unknown>): Promise<OrderDetails> {
  const { row, who } = await load(me, code);
  if (who.side !== "staff") throw fail("forbidden", 403);
  const reason = text(input.reason, ORDER_RULES.reasonMax);
  if (!reason) throw fail("reason_required");
  await inOrder(`order:${row.guid}`, async () => {
    const [fresh, lots] = await Promise.all([freshOrder(row.guid), lotRows([row.guid])]);
    if (!fresh) throw notFound();
    if (fresh.status === "cancelled" || (lots.length && lots.every((l) => stageOf(l) >= STAGE_COUNT))) throw fail("order_closed", 409);
    await ucode.update("trade_order", row.guid, { status: "cancelled", cancelled_at: new Date().toISOString(), cancelled_by_name: actor(me), cancel_reason: reason });
    await log(row.guid, "staff", actor(me), { kind: "order_cancelled", reason });
  });
  return orderDetails((await freshOrder(row.guid)) ?? row, who);
}

/**
 * The buyer rates an order whose every lot has passed its last stage: 1 to 5
 * stars, once, with a comment that is required for a low rating. The factory
 * and B2Tex staff read it.
 */
export async function rateOrder(me: Me, code: string, input: Record<string, unknown>): Promise<OrderDetails> {
  const { row, who } = await load(me, code);
  if (who.side !== "buyer") throw fail("forbidden", 403);
  const stars = int(input.stars, 1, 5);
  if (stars === null) throw fail("invalid_rating");
  const comment = text(input.comment, ORDER_RULES.textMax);
  if (stars <= RATING_NEEDS_COMMENT && !comment) throw fail("comment_required");
  if (!allow("order:" + me.user.id, 300, WINDOW)) throw fail("rate_limited", 429);
  await inOrder(`order:${row.guid}`, async () => {
    const [fresh, lots] = await Promise.all([freshOrder(row.guid), lotRows([row.guid])]);
    if (!fresh) throw notFound();
    if (fresh.status === "cancelled") throw fail("order_closed", 409);
    if (!lots.length || lots.some((l) => stageOf(l) < STAGE_COUNT)) throw fail("order_not_completed", 409);
    if (starsOf(fresh)) throw fail("already_done", 409);
    await ucode.update("trade_order", row.guid, { rating: stars, rating_comment: comment, rated_at: new Date().toISOString(), rated_by_name: actor(me) });
    await log(row.guid, "buyer", actor(me), { kind: "rated", newValue: String(stars), reason: comment });
  });
  return orderDetails((await freshOrder(row.guid)) ?? row, who);
}

/**
 * What buyers gave each factory's orders: the average of the stars, to one
 * decimal, and how many orders were rated. By the factory's id; a factory with
 * no rated order is not in it. With `factoryId`: that factory alone.
 */
export async function buyerRatings(factoryId?: string): Promise<Map<string, { average: number; count: number }>> {
  const rows = await ucode.listAll<OrderRow>("trade_order", factoryId ? { organisation_id: [factoryId] } : {});
  const sums = new Map<string, { sum: number; count: number }>();
  for (const o of rows) {
    const stars = o.status === "cancelled" ? 0 : starsOf(o);
    if (!stars || !o.organisation_id) continue;
    const had = sums.get(o.organisation_id) ?? { sum: 0, count: 0 };
    sums.set(o.organisation_id, { sum: had.sum + stars, count: had.count + 1 });
  }
  return new Map([...sums].map(([id, v]) => [id, { average: Math.round((v.sum / v.count) * 10) / 10, count: v.count }]));
}

/* ---------- files ---------- */

/**
 * Attaches a file. With a lot and a stage: the factory's photo or document on
 * the stage that lot is at. Without: a shared document of the order (the
 * contract, a tech pack), from either side. Answers with the lot or the order.
 */
export async function addOrderFile(me: Me, code: string, file: File, lotCode: string, stageInput: unknown): Promise<OrderDetails | LotDetails> {
  const { row, who } = await load(me, code);
  if (who.side === "staff") throw fail("forbidden", 403);
  const side = who.side;
  const lot = lotCode ? await findLot(row.guid, lotCode) : null;
  if (lot && side !== "maker") throw fail("forbidden", 403);
  const stage = lot ? stageIn(stageInput) : 0;
  const doc = await readDocument(file);
  await inOrder(lot ? lotQueue(lot.guid) : `order-files:${row.guid}:${side}`, async () => {
    const order = await freshOrder(row.guid);
    if (!order) throw notFound();
    if (order.status === "cancelled") throw fail("order_closed", 409);
    if (lot) mustBeCurrent(stage, stageOf((await freshLot(lot.guid)) ?? lot));
    const files = await fileRows(row.guid);
    const same = lot ? files.filter((f) => f.lot_id === lot.guid && whole(f.stage) === stage) : files.filter((f) => !f.lot_id && fileSide(f) === side);
    if (same.length >= (lot ? ORDER_RULES.maxStageFiles : ORDER_RULES.maxOrderFiles)) throw fail("too_many_files", 409);
    const stored = await storeEncrypted(doc.bytes);
    try {
      await ucode.create("order_file", {
        trade_order_id: row.guid,
        lot_id: lot?.guid ?? "",
        stage,
        side,
        file_name: doc.fileName,
        mime: doc.mime,
        size: doc.bytes.length,
        storage_id: stored.id,
        storage_name: stored.name,
        storage_link: stored.link,
        uploaded_by_id: me.user.id,
        uploaded_by_name: actor(me),
      });
    } catch (e) {
      // Do not leave bytes in storage that no row points to.
      await storage.remove(stored).catch(() => undefined);
      throw e;
    }
  });
  return lot ? lotDetails(row.guid, lot.guid, who) : orderDetails(row, who);
}

async function findFile(orderId: string, id: string): Promise<FileRow> {
  if (!UUID.test(id)) throw notFound();
  const file = (await ucode.list<FileRow>("order_file", { guid: [id] }, 1))[0];
  // A file of another order does not exist here.
  if (!file || file.trade_order_id !== orderId) throw notFound();
  return file;
}

/** A file of an order, decrypted, for those who may see it (see `maySee`). */
export async function openOrderFile(me: Me, code: string, id: string): Promise<Download> {
  const { row, who } = await load(me, code);
  const file = await findFile(row.guid, id);
  if (!maySee(file, who, file.lot_id ? await freshLot(file.lot_id) : undefined) || !file.storage_link) throw notFound();
  return { bytes: await readEncrypted(file.storage_link), mime: file.mime || "application/octet-stream", name: file.file_name ?? "" };
}

/** The side that attached a file takes it back: a stage's file while the stage is open, a shared document while the order runs. */
export async function removeOrderFile(me: Me, code: string, id: string): Promise<OrderDetails | LotDetails> {
  const { row, who } = await load(me, code);
  if (who.side === "staff") throw fail("forbidden", 403);
  const file = await findFile(row.guid, id);
  const lot = file.lot_id ? await freshLot(file.lot_id) : undefined;
  // A file the asker may not see does not exist for them.
  if (!maySee(file, who, lot)) throw notFound();
  if (fileSide(file) !== who.side) throw fail("forbidden", 403);
  if (row.status === "cancelled") throw fail("order_closed", 409);
  if (lot) mustBeCurrent(whole(file.stage), stageOf(lot));
  await ucode.remove("order_file", file.guid);
  // The row first: a file left in storage is unreadable, a row without its file is a broken link.
  if (file.storage_id && file.storage_name) await storage.remove({ id: file.storage_id, name: file.storage_name }).catch(() => console.error(`[orders] could not remove the stored bytes of file ${file.guid}`));
  return lot ? lotDetails(row.guid, lot.guid, who) : orderDetails(row, who);
}
