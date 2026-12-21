/**
 * Requests between a buyer and a factory.
 *
 * A buyer company sends a request to a factory whose passport it has opened:
 * a specification, delivery and payment terms, and files. The two sides then
 * talk in the request's chat; the factory answers with an offer or declines
 * with a reason. A request is free and has no escrow.
 *
 * On an offer the buyer can place an order: pieces, a price a piece and the
 * days to shipping, in numbers (the offer's own price and lead time are free
 * text). The factory confirms exactly these numbers, and an order starts in
 * production tracking (orders.ts); the request stays open as their chat.
 *
 * ucode tables: `buyer_request` (one row per request, linked to the factory),
 * `request_message` (the chat) and `request_file` (attachments, stored
 * encrypted like every uploaded file).
 *
 * Who sees what: the buyer company sees its own requests, the factory sees the
 * requests sent to it, B2Tex staff see all of them and change none.
 *
 * ucode has no transactions: whatever decides a request (an offer, an order,
 * its confirmation, a decline) runs one at a time per request (queue.ts).
 */
import "server-only";
import {
  DECLINE_REASONS,
  INCOTERMS,
  PAYMENTS,
  REQUEST_RULES,
  REQUEST_STATUSES,
  SPEC_FIELDS,
  totalQuantity,
  type RequestDetails,
  type RequestFile,
  type RequestMessage,
  type RequestOrder,
  type RequestStatus,
  type Spec,
  type TradeRequest,
} from "@/data/requests";
import type { Me } from "@/data/types";
import { toPrice } from "@/data/tenders";
import { HttpError, fail, int, notFound, oneOf, text } from "./api";
import { isListed, isOpenTo, listedByCode } from "./factories";
import { readDocument, readEncrypted, storeEncrypted, type Download } from "./files";
import { allow } from "./http";
import { orderForRequest } from "./orders";
import { getOrg, iso, type OrgRow } from "./orgs";
import { inOrder } from "./queue";
import { storage, ucode } from "./ucode";

type RequestRow = {
  guid: string;
  code?: string | null;
  organisation_id?: string | null;
  organisation_id_data?: OrgRow | null;
  buyer_org_id?: string | null;
  buyer_org_name?: string | null;
  buyer_country?: string | null;
  buyer_user_name?: string | null;
  product?: string | null;
  quantity?: string | null;
  incoterms?: string | null;
  payment?: string | null;
  spec?: string | null;
  source?: string | null;
  status?: string | null;
  decline_reason?: string | null;
  offer_price?: string | null;
  offer_lead_time?: string | null;
  offer_payment?: string | null;
  offer_note?: string | null;
  offered_at?: string | null;
  answered_by_name?: string | null;
  /** The order the buyer placed on the offer: "placed" until the factory confirms, then "confirmed"; "" when there is none. */
  order_state?: string | null;
  order_quantity?: number | null;
  order_unit_price?: string | null;
  order_lead_days?: number | null;
  order_placed_at?: string | null;
  order_placed_by_name?: string | null;
  order_confirmed_at?: string | null;
  order_confirmed_by_name?: string | null;
  order_code?: string | null;
  buyer_unread?: number | null;
  maker_unread?: number | null;
  last_activity_at?: string | null;
  created_at?: string | null;
};
type MessageRow = { guid: string; side?: string | null; author_name?: string | null; text?: string | null; at?: string | null; created_at?: string | null };
type FileRow = {
  guid: string;
  buyer_request_id?: string | null;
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

const WINDOW = 10 * 60_000;
const CODE = /^RQ-\d{1,9}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const count = (v: unknown) => (typeof v === "number" && v > 0 ? v : 0);
const whole = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.trunc(v) : 0);
const actor = (me: Me) => me.user.name || me.user.email;

/* ---------- who is asking ---------- */

type Side = "buyer" | "maker" | "staff";

/**
 * The side of a request the user is on, and their company. A factory gets
 * requests once its capacity is confirmed, as its panel says; before that the
 * section is closed here too.
 */
function sideOf(me: Me): { side: Side; orgId: string } {
  if (me.role === "admin") return { side: "staff", orgId: "" };
  if (me.role === "buyer" && me.org?.kind === "buyer") return { side: "buyer", orgId: me.org.id };
  if (me.role === "maker" && me.org?.kind === "maker") {
    if (me.org.makerStatus !== "verified" && me.org.makerStatus !== "audited") throw fail("locked", 403);
    return { side: "maker", orgId: me.org.id };
  }
  throw fail("forbidden", 403);
}

/** Whether the request is the asker's to see. */
const isParty = (row: RequestRow, who: { side: Side; orgId: string }) =>
  who.side === "staff" || (who.side === "buyer" && row.buyer_org_id === who.orgId) || (who.side === "maker" && row.organisation_id === who.orgId);

/* ---------- shapes ---------- */

function parseSpec(raw: string | null | undefined): Spec {
  const out: Spec = {};
  try {
    const v: unknown = raw ? JSON.parse(raw) : {};
    if (v && typeof v === "object" && !Array.isArray(v)) for (const [key] of SPEC_FIELDS) out[key] = text((v as Record<string, unknown>)[key], REQUEST_RULES.specMax);
  } catch {
    // an unreadable specification is shown as empty
  }
  return out;
}

/**
 * The status the screens show. The row's own status is one of new, negotiating,
 * offer and declined; an order placed on the offer has its own column.
 */
function statusOf(r: RequestRow): RequestStatus {
  if (r.status === "declined") return "declined";
  if (r.order_state === "confirmed") return "ordered";
  if (r.order_state === "placed" && r.status === "offer") return "ordering";
  return oneOf(r.status, ["new", "negotiating", "offer"] as const) ?? "new";
}

function toOrder(r: RequestRow, status: RequestStatus): RequestOrder | null {
  if (status !== "ordering" && status !== "ordered") return null;
  const done = status === "ordered";
  return {
    quantity: whole(r.order_quantity),
    unitPrice: r.order_unit_price ?? "",
    leadDays: whole(r.order_lead_days),
    placedAt: iso(r.order_placed_at),
    placedBy: r.order_placed_by_name ?? "",
    confirmedAt: done ? iso(r.order_confirmed_at) : "",
    confirmedBy: done ? (r.order_confirmed_by_name ?? "") : "",
    code: done ? (r.order_code ?? "") : "",
  };
}

function toRequest(r: RequestRow, side: Side): TradeRequest {
  const status = statusOf(r);
  return {
    code: r.code ?? "",
    status,
    product: r.product ?? "",
    quantity: r.quantity ?? "",
    incoterms: r.incoterms ?? "",
    payment: r.payment ?? "",
    spec: parseSpec(r.spec),
    source: r.source ?? "",
    createdAt: iso(r.created_at),
    lastActivityAt: iso(r.last_activity_at) || iso(r.created_at),
    factory: { code: r.organisation_id_data?.code ?? "", name: r.organisation_id_data?.name ?? "" },
    buyer: { name: r.buyer_org_name ?? "", country: r.buyer_country ?? "", contact: r.buyer_user_name ?? "" },
    unread: side === "buyer" ? count(r.buyer_unread) : side === "maker" ? count(r.maker_unread) : 0,
    declineReason: r.decline_reason ?? "",
    offer: r.offered_at ? { price: r.offer_price ?? "", leadTime: r.offer_lead_time ?? "", payment: r.offer_payment ?? "", note: r.offer_note ?? "", at: iso(r.offered_at), by: r.answered_by_name ?? "" } : null,
    order: toOrder(r, status),
  };
}

const toMessage = (m: MessageRow): RequestMessage => ({
  id: m.guid,
  side: m.side === "buyer" || m.side === "maker" ? m.side : "system",
  author: m.author_name ?? "",
  text: m.text ?? "",
  at: iso(m.at ?? m.created_at),
});

const toFile = (f: FileRow): RequestFile => ({
  id: f.guid,
  side: f.side === "maker" ? "maker" : "buyer",
  fileName: f.file_name ?? "",
  mime: f.mime ?? "",
  size: typeof f.size === "number" ? f.size : 0,
  uploadedBy: f.uploaded_by_name ?? "",
  createdAt: iso(f.created_at),
});

/* ---------- reading ---------- */

/** The asker's requests, the most recently active first. */
export async function listRequests(me: Me): Promise<TradeRequest[]> {
  const who = sideOf(me);
  const rows = await ucode.listAll<RequestRow>("buyer_request", who.side === "buyer" ? { buyer_org_id: [who.orgId] } : who.side === "maker" ? { organisation_id: [who.orgId] } : {});
  return rows.map((r) => toRequest(r, who.side)).sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
}

/** Every request a buyer company has sent, the most recently active first. For B2Tex staff. */
export async function requestsOfBuyer(buyerOrgId: string): Promise<TradeRequest[]> {
  const rows = await ucode.listAll<RequestRow>("buyer_request", { buyer_org_id: [buyerOrgId] });
  return rows.map((r) => toRequest(r, "staff")).sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
}

/** How many requests each buyer company has sent, by company id. */
export async function requestCountsByBuyer(): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const r of await ucode.listAll<RequestRow>("buyer_request")) if (r.buyer_org_id) counts.set(r.buyer_org_id, (counts.get(r.buyer_org_id) ?? 0) + 1);
  return counts;
}

/**
 * How many requests wait for the asker: with unread messages for a buyer or a
 * factory, not answered yet for B2Tex staff. For the menu badge.
 */
export async function waitingCount(me: Me): Promise<number> {
  let who: { side: Side; orgId: string };
  try {
    who = sideOf(me);
  } catch (e) {
    // The menu asks this for every user: a factory whose section is still closed has nothing waiting.
    if (e instanceof HttpError && e.code === "locked") return 0;
    throw e;
  }
  if (who.side === "staff") return (await ucode.listAll<RequestRow>("buyer_request", { status: ["new"] })).length;
  return (await listRequests(me)).filter((r) => r.unread > 0).length;
}

async function findRow(me: Me, code: string): Promise<{ row: RequestRow; who: { side: Side; orgId: string } }> {
  const who = sideOf(me);
  if (!CODE.test(code)) throw notFound();
  const row = (await ucode.list<RequestRow>("buyer_request", { code: [code] }, 1))[0];
  // Someone else's request does not exist for the asker.
  if (!row || !isParty(row, who)) throw notFound();
  return { row, who };
}

const messagesOf = async (requestId: string): Promise<RequestMessage[]> =>
  (await ucode.listAll<MessageRow>("request_message", { buyer_request_id: [requestId] }))
    // ucode keeps `at` to the second; the time the row was stored settles the order within one.
    .sort((a, b) => (a.at ?? "").localeCompare(b.at ?? "") || (a.created_at ?? "").localeCompare(b.created_at ?? ""))
    .map(toMessage);

const fileRows = (requestId: string) => ucode.list<FileRow>("request_file", { buyer_request_id: [requestId] }, 100);

async function details(row: RequestRow, side: Side): Promise<RequestDetails> {
  const [messages, files] = await Promise.all([messagesOf(row.guid), fileRows(row.guid)]);
  return { request: toRequest(row, side), messages, files: files.map(toFile).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) };
}

/** One request with its chat and files. Reading it marks it as read for the asker's side. */
export async function getRequest(me: Me, code: string): Promise<RequestDetails> {
  const { row, who } = await findRow(me, code);
  const column = who.side === "buyer" ? "buyer_unread" : who.side === "maker" ? "maker_unread" : null;
  if (column && count(row[column])) {
    await ucode.update("buyer_request", row.guid, { [column]: 0 });
    row[column] = 0;
  }
  return details(row, who.side);
}

/* ---------- writing ---------- */

/** A line the portal writes into the chat itself: a short fixed phrase, so it can be shown in any language. */
const systemLine = (requestId: string, line: string, by: string) => ucode.create("request_message", { buyer_request_id: requestId, side: "system", author_name: by, text: line, at: new Date().toISOString() });

/** What changes on the request row when one side does something the other should notice. */
const noticeFor = (row: RequestRow, side: "buyer" | "maker") =>
  side === "buyer" ? { maker_unread: count(row.maker_unread) + 1, last_activity_at: new Date().toISOString() } : { buyer_unread: count(row.buyer_unread) + 1, last_activity_at: new Date().toISOString() };

/**
 * A buyer sends a request to a factory. The factory must be listed and its
 * passport opened by the buyer's company: an anonymous factory cannot be written to.
 */
export async function createRequest(me: Me, input: Record<string, unknown>): Promise<RequestDetails> {
  const who = sideOf(me);
  if (who.side !== "buyer") throw fail("forbidden", 403);
  const factory = await listedByCode(text(input.factory, 20));
  if (!(await isOpenTo(who.orgId, factory.guid))) throw fail("factory_locked", 403);

  const raw = input.spec && typeof input.spec === "object" && !Array.isArray(input.spec) ? (input.spec as Record<string, unknown>) : {};
  const spec: Spec = {};
  for (const [key] of SPEC_FIELDS) {
    if (typeof raw[key] === "string" && raw[key].trim().length > REQUEST_RULES.specMax) throw fail("invalid_field", 400, { field: key });
    spec[key] = text(raw[key], REQUEST_RULES.specMax);
  }
  if (!spec.product) throw fail("product_required");
  const incoterms = oneOf(input.incoterms, INCOTERMS);
  if (!incoterms) throw fail("invalid_incoterms");
  const payment = oneOf(input.payment, PAYMENTS);
  if (!payment) throw fail("invalid_payment");
  if (!allow("request:" + who.orgId, 20, WINDOW)) throw fail("rate_limited", 429);

  const now = new Date().toISOString();
  const created = await ucode.create<RequestRow>("buyer_request", {
    organisation_id: factory.guid,
    buyer_org_id: who.orgId,
    buyer_org_name: me.org?.name ?? "",
    buyer_country: me.org?.country ?? "",
    buyer_user_id: me.user.id,
    buyer_user_name: actor(me),
    product: spec.product,
    quantity: totalQuantity(spec.perSize, spec.perColour),
    incoterms,
    payment,
    spec: JSON.stringify(spec), // a JSON field holds a string
    source: oneOf(input.source, ["catalog", "map"] as const) ?? "catalog",
    status: "new",
    buyer_unread: 0,
    maker_unread: 1,
    last_activity_at: now,
  });
  await systemLine(created.guid, "Request created", actor(me));
  // The created row comes back without its code and its factory; read it again.
  const row = (await ucode.list<RequestRow>("buyer_request", { guid: [created.guid] }, 1))[0] ?? created;
  return details(row, "buyer");
}

/** A declined request is closed: nothing more is written to it. */
function mustBeOpen(row: RequestRow) {
  if (row.status === "declined") throw fail("request_closed", 409);
}

/**
 * A factory cannot write to a buyer company that B2Tex has blocked (or that is
 * gone): nobody there can read it. Declining stays possible.
 */
async function buyerMustBeReachable(row: RequestRow) {
  const buyer = row.buyer_org_id && UUID.test(row.buyer_org_id) ? await getOrg(row.buyer_org_id) : null;
  if (!buyer || buyer.status === "blocked") throw fail("buyer_unavailable", 409);
}

/** A buyer or the factory writes in the chat. The factory's first message starts the negotiation. */
export async function postMessage(me: Me, code: string, input: unknown): Promise<RequestDetails> {
  const { row, who } = await findRow(me, code);
  if (who.side === "staff") throw fail("forbidden", 403);
  mustBeOpen(row);
  // A factory that is no longer listed (blocked, or back on basic registration) cannot be written to.
  if (who.side === "buyer" && !isListed(row.organisation_id_data)) throw fail("factory_unavailable", 409);
  if (who.side === "maker") await buyerMustBeReachable(row);
  if (typeof input === "string" && input.trim().length > REQUEST_RULES.messageMax) throw fail("message_long");
  const body = text(input, REQUEST_RULES.messageMax);
  if (!body) throw fail("message_required");
  if (!allow("message:" + me.user.id, 60, WINDOW)) throw fail("rate_limited", 429);

  await ucode.create("request_message", { buyer_request_id: row.guid, side: who.side, author_id: me.user.id, author_name: actor(me), text: body, at: new Date().toISOString() });
  const change = { ...noticeFor(row, who.side), ...(who.side === "maker" && row.status === "new" ? { status: "negotiating" } : {}) };
  await ucode.update("buyer_request", row.guid, change);
  return details({ ...row, ...change }, who.side);
}

/**
 * Runs something that decides a request, in its turn: the row is read again
 * first, so two people deciding at the same moment do not both pass a check.
 */
async function decide(me: Me, code: string, side: "buyer" | "maker", work: (row: RequestRow) => Promise<RequestRow>): Promise<RequestDetails> {
  const found = await findRow(me, code);
  if (found.who.side !== side) throw fail("forbidden", 403);
  return details(
    await inOrder(`request:${found.row.guid}`, async () => {
      const row = (await ucode.list<RequestRow>("buyer_request", { guid: [found.row.guid] }, 1))[0];
      if (!row) throw notFound();
      mustBeOpen(row);
      return work(row);
    }),
    side
  );
}

/** Once an order has started, the terms it was made on stay as they are. */
function mustNotBeOrdered(row: RequestRow) {
  if (row.order_state === "confirmed") throw fail("request_ordered", 409);
}

/** The factory sends its terms. Sending again replaces them, until an order has started. */
export function sendOffer(me: Me, code: string, input: Record<string, unknown>): Promise<RequestDetails> {
  return decide(me, code, "maker", async (row) => {
    mustNotBeOrdered(row);
    await buyerMustBeReachable(row);
    const price = text(input.price, 80);
    if (!price) throw fail("price_required");
    const leadTime = text(input.leadTime, 80);
    if (!leadTime) throw fail("lead_time_required");
    const change = {
      status: "offer",
      offer_price: price,
      offer_lead_time: leadTime,
      offer_payment: text(input.payment, 80),
      offer_note: text(input.note, 1000),
      offered_at: new Date().toISOString(),
      answered_by_name: actor(me),
      ...noticeFor(row, "maker"),
    };
    await ucode.update("buyer_request", row.guid, change);
    await systemLine(row.guid, row.offered_at ? "Offer updated" : "Offer sent", actor(me));
    return { ...row, ...change };
  });
}

/** The factory declines, with a reason the buyer reads. This closes the request, and with it an order the buyer placed. */
export function declineRequest(me: Me, code: string, input: Record<string, unknown>): Promise<RequestDetails> {
  return decide(me, code, "maker", async (row) => {
    mustNotBeOrdered(row);
    // One of the usual reasons, or the factory's own words.
    const reason = oneOf(input.reason, DECLINE_REASONS) ?? text(input.reason, 200);
    if (!reason) throw fail("reason_required");
    const change = { status: "declined", decline_reason: reason, answered_by_name: actor(me), ...noticeFor(row, "maker") };
    await ucode.update("buyer_request", row.guid, change);
    await systemLine(row.guid, "Request declined", actor(me));
    return { ...row, ...change };
  });
}

/* ---------- an order on the offer ---------- */

/** The numbers of an order, checked, as they are stored. */
function orderNumbers(input: Record<string, unknown>) {
  const quantity = int(input.quantity, 1, REQUEST_RULES.maxQuantity);
  if (quantity === null) throw fail("invalid_quantity");
  const unitPrice = toPrice(input.unitPrice);
  if (!unitPrice) throw fail(text(input.unitPrice, 40) ? "invalid_price" : "price_required");
  const leadDays = int(input.leadDays, 1, REQUEST_RULES.maxLeadDays);
  if (leadDays === null) throw fail("invalid_lead_days");
  return { quantity, unitPrice, leadDays };
}

/**
 * The buyer places an order on the factory's offer: how many pieces, at what
 * price a piece, shipped in how many days. Nothing starts until the factory
 * confirms; placing again replaces the numbers.
 */
export function placeOrder(me: Me, code: string, input: Record<string, unknown>): Promise<RequestDetails> {
  return decide(me, code, "buyer", async (row) => {
    mustNotBeOrdered(row);
    if (row.status !== "offer" || !row.offered_at) throw fail("offer_required", 409);
    if (!isListed(row.organisation_id_data)) throw fail("factory_unavailable", 409);
    const n = orderNumbers(input);
    if (!allow("request-order:" + me.user.id, 30, WINDOW)) throw fail("rate_limited", 429);
    const change = {
      order_state: "placed",
      order_quantity: n.quantity,
      order_unit_price: n.unitPrice,
      order_lead_days: n.leadDays,
      order_placed_at: new Date().toISOString(),
      order_placed_by_name: actor(me),
      ...noticeFor(row, "buyer"),
    };
    await ucode.update("buyer_request", row.guid, change);
    await systemLine(row.guid, row.order_state === "placed" ? "Order changed" : "Order placed", actor(me));
    return { ...row, ...change };
  });
}

/** The buyer takes back an order the factory has not confirmed. The offer stands. */
export function withdrawOrder(me: Me, code: string): Promise<RequestDetails> {
  return decide(me, code, "buyer", async (row) => {
    mustNotBeOrdered(row);
    if (statusOf(row) !== "ordering") throw fail("no_order", 409);
    const change = { order_state: "", ...noticeFor(row, "buyer") };
    await ucode.update("buyer_request", row.guid, change);
    await systemLine(row.guid, "Order withdrawn", actor(me));
    return { ...row, ...change };
  });
}

/**
 * The factory confirms the order the buyer placed, and the order starts. It
 * says which numbers it is agreeing to: if the buyer has changed them since
 * the factory's page was loaded, nothing starts.
 */
export function confirmOrder(me: Me, code: string, input: Record<string, unknown>): Promise<RequestDetails> {
  return decide(me, code, "maker", async (row) => {
    if (row.order_state === "confirmed") throw fail("already_done", 409);
    if (statusOf(row) !== "ordering") throw fail("no_order", 409);
    const seen = orderNumbers(input);
    if (seen.quantity !== whole(row.order_quantity) || Number(seen.unitPrice) !== Number(row.order_unit_price) || seen.leadDays !== whole(row.order_lead_days)) throw fail("order_changed", 409);
    await buyerMustBeReachable(row);
    const orderCode = await orderForRequest(row.guid, actor(me));
    const change = { order_state: "confirmed", order_code: orderCode, order_confirmed_at: new Date().toISOString(), order_confirmed_by_name: actor(me), ...noticeFor(row, "maker") };
    await ucode.update("buyer_request", row.guid, change);
    await systemLine(row.guid, "Order confirmed", actor(me));
    return { ...row, ...change };
  });
}

/* ---------- files ---------- */

/** Either side attaches a file: a tech pack, a reference photo, a quote. */
export async function addRequestFile(me: Me, code: string, file: File): Promise<RequestDetails> {
  const { row, who } = await findRow(me, code);
  if (who.side === "staff") throw fail("forbidden", 403);
  mustBeOpen(row);
  const side = who.side;
  if (side === "maker") await buyerMustBeReachable(row);
  const doc = await readDocument(file);
  if ((await fileRows(row.guid)).filter((f) => (f.side === "maker" ? "maker" : "buyer") === side).length >= REQUEST_RULES.maxFiles) throw fail("too_many_files", 409);

  const stored = await storeEncrypted(doc.bytes);
  try {
    await ucode.create("request_file", {
      buyer_request_id: row.guid,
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
  const change = noticeFor(row, side);
  await ucode.update("buyer_request", row.guid, change);
  await systemLine(row.guid, "File attached", actor(me));
  return details({ ...row, ...change }, side);
}

async function findFile(row: RequestRow, id: string): Promise<FileRow> {
  if (!UUID.test(id)) throw notFound();
  const file = (await ucode.list<FileRow>("request_file", { guid: [id] }, 1))[0];
  // A file of another request does not exist here.
  if (!file || file.buyer_request_id !== row.guid) throw notFound();
  return file;
}

/** A file of a request, decrypted, for the two sides and B2Tex staff. */
export async function openRequestFile(me: Me, code: string, id: string): Promise<Download> {
  const { row } = await findRow(me, code);
  const file = await findFile(row, id);
  if (!file.storage_link) throw notFound();
  return { bytes: await readEncrypted(file.storage_link), mime: file.mime || "application/octet-stream", name: file.file_name ?? "" };
}

/** The side that attached a file takes it back, while the request is open. */
export async function removeRequestFile(me: Me, code: string, id: string): Promise<RequestDetails> {
  const { row, who } = await findRow(me, code);
  if (who.side === "staff") throw fail("forbidden", 403);
  mustBeOpen(row);
  const file = await findFile(row, id);
  if ((file.side === "maker" ? "maker" : "buyer") !== who.side) throw fail("forbidden", 403);
  await ucode.remove("request_file", file.guid);
  // The row first: a file left in storage is unreadable, a row without its file is a broken link.
  if (file.storage_id && file.storage_name) await storage.remove({ id: file.storage_id, name: file.storage_name }).catch(() => console.error(`[requests] could not remove the stored bytes of file ${file.guid}`));
  return details(row, who.side);
}
