/**
 * Orders and production tracking: what /api/orders returns, the stages a lot
 * goes through and what the factory reports on each. Shared by the server,
 * which checks and stores them, and the screens of all three panels.
 *
 * An order starts from an awarded tender and holds lots (one article each).
 * A lot passes 11 stages in order. On each the factory fills in a report and
 * closes the stage; the buyer then reads the report and approves it or says
 * what does not match; B2Tex can verify it on site, writes to both sides on a
 * discrepancy and can settle it, and can move a deadline the sides agreed on.
 * When every lot has passed its last stage the buyer rates the order.
 */
import type { MakerStatus, Tone } from "./types";

/** The stages of a lot, in order. A lot's `stage` is the one it is at; 11 means all are closed. */
export const STAGES = ["Contract", "Raw materials", "Production start", "Cutting", "Sewing", "Inline QC", "Finishing", "Final QC", "Packing", "Ready to ship", "Shipped"] as const;
export const STAGE_COUNT = STAGES.length;
/** The stage whose report is made of lays and bundles. */
export const CUTTING = 3;
/** The report of each stage: its form code and its name. */
export const STAGE_DOCS: [string, string][] = [
  ["BTX-01", "Order confirmation"],
  ["BTX-02", "Fabric availability"],
  ["BTX-04", "Production and cutting schedule"],
  ["BTX-05", "Cutting and lay report"],
  ["BTX-07", "Sewing report"],
  ["BTX-09", "Inline QC report"],
  ["BTX-10", "Finishing report"],
  ["BTX-09", "Final QC report"],
  ["BTX-11", "Packing list"],
  ["BTX-12", "Ready to ship notice"],
  ["BTX-13", "Dispatch note"],
];
/** How long each stage usually takes, in days: a new lot's plan spreads its lead time in these shares. */
export const STAGE_DAYS = [3, 6, 2, 6, 12, 3, 5, 3, 4, 2, 3];

/** How far a closed stage's report is confirmed: by the factory, by the buyer, by B2Tex on site. */
export const LEVELS = ["Draft", "Factory declared", "Buyer approved", "Independently verified"] as const;
export const LEVEL_TEXT = ["", "Entered and confirmed by the factory.", "The buyer read the report and approved it.", "Checked on site by B2Tex."];

/* ---------- what the factory reports on each stage ---------- */

export type FieldKind = "text" | "number" | "decimal" | "date" | "select";
export interface StageField {
  key: string;
  label: string;
  kind: FieldKind;
  options?: readonly string[];
}
const f = (key: string, label: string, kind: FieldKind = "text", options?: readonly string[]): StageField => ({ key, label, kind, options });

const QC: StageField[] = [
  f("result", "Result", "select", ["Approved", "Partially approved", "Rejected"]),
  f("inspected", "Inspected, pcs", "number"),
  f("major", "Major defects", "number"),
  f("minor", "Minor defects", "number"),
  f("action", "Action taken"),
];

/** The fields of each stage's report, by stage. Cutting has none: its report is the lays. */
export const STAGE_FIELDS: StageField[][] = [
  [f("contractNo", "Contract no."), f("signedOn", "Contract signed", "date"), f("advance", "Advance payment", "select", ["Not due", "Waiting", "Received"])],
  [
    f("fabric", "Fabric"),
    f("needed", "Fabric needed, kg", "number"),
    f("inStock", "In stock, kg", "number"),
    f("fabricStatus", "Fabric status", "select", ["Sufficient", "Ordered", "Insufficient"]),
    f("incomingQc", "Incoming QC", "select", ["Passed", "Pending", "Not passed"]),
    f("batches", "Fabric batches"),
  ],
  [f("line", "Line"), f("operators", "Operators", "number"), f("startDate", "Start date", "date"), f("dailyOutput", "Daily output plan, pcs", "number"), f("shifts", "Shifts", "number")],
  [],
  [f("sewn", "Pieces sewn", "number"), f("passed", "Passed to QC, pcs", "number"), f("line", "Line"), f("operators", "Operators", "number")],
  QC,
  [f("ironed", "Pieces ironed", "number"), f("labels", "Labels and hangtags", "select", ["Done", "In progress"]), f("print", "Print / embroidery")],
  [QC[0], f("aql", "AQL"), ...QC.slice(1)],
  [
    f("packed", "Pieces packed", "number"),
    f("cartons", "Cartons", "number"),
    f("perCarton", "Pieces per carton", "number"),
    f("gross", "Gross weight, kg", "decimal"),
    f("net", "Net weight, kg", "decimal"),
    f("volume", "Volume, m³", "decimal"),
    f("pallets", "Pallets", "number"),
    f("marking", "Marking"),
  ],
  [f("ready", "Ready quantity, pcs", "number"), f("pickup", "Pick-up date", "date"), f("documents", "Shipping documents")],
  [f("carrier", "Carrier"), f("truck", "Truck and seal"), f("cmr", "CMR no."), f("departed", "Departed", "date"), f("eta", "ETA", "date")],
];

/** What the forms and the server keep to. */
export const ORDER_RULES = {
  maxLots: 20,
  maxLays: 60,
  /** Bundles one lay can be split into. */
  maxBundles: 400,
  /** Sizes one lay can hold. */
  maxSizes: 12,
  /** Longest text of one report field. */
  valueMax: 200,
  noteMax: 1000,
  /** Longest discrepancy, and answer to one. */
  textMax: 1000,
  reasonMax: 200,
  /** Files on one stage of a lot. */
  maxStageFiles: 12,
  /** Shared documents one side may attach to an order. */
  maxOrderFiles: 10,
};

/* ---------- statuses ---------- */

/** contract: no lot has left the first stage; completed: every lot has passed the last one. */
export type OrderStatus = "contract" | "production" | "completed" | "cancelled";
export const ORDER_STATUSES: OrderStatus[] = ["contract", "production", "completed", "cancelled"];
export const ORDER_STATUS: Record<OrderStatus, [string, Tone]> = {
  contract: ["Contract stage", "nt"],
  production: ["In production", "wa"],
  completed: ["Completed", "ok"],
  cancelled: ["Cancelled", "no"],
};

export const lotStatus = (l: { stage: number }): [string, Tone | "tq"] =>
  l.stage >= STAGE_COUNT ? ["Completed", "ok"] : l.stage === 10 ? ["Shipping", "tq"] : l.stage === 9 ? ["Ready to ship", "tq"] : l.stage === 0 ? ["Contract stage", "nt"] : ["In production", "wa"];

/** How far a lot is, in percent: closed stages, and half of the one it is at. */
export const lotProgress = (l: { stage: number }) => Math.round((Math.min(STAGE_COUNT, l.stage + (l.stage < STAGE_COUNT ? 0.5 : 0)) / STAGE_COUNT) * 100);

/** The name of the stage a lot is at. */
export const stageName = (stage: number) => (stage < STAGE_COUNT ? STAGES[stage] : "All stages done");

/* ---------- shapes ---------- */

/** A lot, as the asker may see it. */
export interface Lot {
  /** LOT-0012 */
  code: string;
  name: string;
  article: string;
  colours: string;
  quantity: number;
  /** Per piece, in US dollars, as text ("7.95"). */
  unitPrice: string;
  /** 0 to 10: the stage it is at; 11: every stage is closed. */
  stage: number;
  /** The planned end of each stage ("2027-01-15"). */
  plan: string[];
  /** The day each stage was closed ("" while open). */
  fact: string[];
  /** The confirmation level of each stage's report: 0 while the stage is open, then 1 to 3. */
  levels: number[];
  /** Stages with a discrepancy that is not settled. */
  disputed: number[];
  /** Of those, the ones B2Tex has not written on yet. */
  unheard: number[];
}

/** How many days the stage a lot is at is behind its plan; 0 when it is on time or the lot is done. */
export const lateDays = (l: { stage: number; plan: string[] }) => (l.stage < STAGE_COUNT && l.plan[l.stage] && l.plan[l.stage] < today() ? daysBetween(l.plan[l.stage], today()) : 0);

/** The buyer's rating of a completed order: given once, read by the factory and B2Tex. */
export interface OrderRating {
  /** 1 to 5. */
  stars: number;
  comment: string;
  by: string;
  at: string;
}
export const RATING_TEXT = ["", "Very bad", "Bad", "Acceptable", "Good", "Excellent"] as const;
/** From this many stars down, the buyer must say what went wrong. */
export const RATING_NEEDS_COMMENT = 3;

/** An order, as the asker may see it. */
export interface Order {
  /** OR-0007 */
  code: string;
  title: string;
  status: OrderStatus;
  /** `code` is for B2Tex staff only ("" otherwise). */
  buyer: { code: string; name: string; country: string };
  factory: { code: string; name: string; city: string; region: string; makerStatus: MakerStatus };
  incoterms: string;
  payment: string;
  /** The tender it started from. */
  source: { kind: string; code: string };
  createdAt: string;
  lots: Lot[];
  /** Pieces in all lots, and their value in US dollars. */
  quantity: number;
  value: number;
  /** Percent, weighted by the lots' quantities. */
  progress: number;
  /** The latest planned end among the lots ("" without lots). */
  planEnd: string;
  /**
   * How many things on this order wait for the asker. B2Tex staff: discrepancies
   * they have not written on. A buyer: also a completed order it has not rated.
   */
  waiting: number;
  /** null until the buyer rates the completed order. */
  rating: OrderRating | null;
  cancelledAt: string;
  cancelReason: string;
}

export type TrailAction = "entered" | "confirmed" | "approved" | "verified";
export const TRAIL_TEXT: Record<TrailAction, string> = { entered: "Entered the report", confirmed: "Checked and confirmed", approved: "Approved", verified: "Verified on site" };
export interface TrailEntry {
  action: TrailAction;
  by: string;
  at: string;
}

/** What the buyer says does not match in a confirmed report, and what became of it. */
export interface Discrepancy {
  text: string;
  by: string;
  at: string;
  answer: string;
  answeredBy: string;
  answeredAt: string;
  /** What B2Tex wrote to both sides: a note while it is open, the decision when B2Tex settled it. */
  staffNote: string;
  staffBy: string;
  staffAt: string;
  /** "" while it is open. */
  resolvedAt: string;
  /** Who settled it: the buyer, by approving, or B2Tex, by its decision. */
  resolvedBy: "" | "buyer" | "staff";
}

export interface Bundle {
  no: number;
  size: string;
  quantity: number;
  master: string;
}

/** A lay of the cutting stage. */
export interface Lay {
  id: string;
  no: number;
  date: string;
  batch: string;
  colour: string;
  width: string;
  length: string;
  layers: number;
  fabricKg: string;
  /** Pieces by size: [size, pieces]. */
  sizes: [string, number][];
  pieces: number;
  waste: string;
  bundles: Bundle[];
  /** draft: entered, not confirmed yet; ok: confirmed, the buyer sees it. */
  status: "draft" | "ok";
  enteredBy: string;
  enteredAt: string;
  confirmedBy: string;
  confirmedAt: string;
}

/** A file of an order. The file itself is at /api/orders/{code}/files/{id}. */
export interface OrderFile {
  id: string;
  /** The lot's code and the stage it belongs to; "" and 0 for a shared document of the order. */
  lot: string;
  stage: number;
  side: "buyer" | "maker";
  fileName: string;
  mime: string;
  /** Bytes. */
  size: number;
  uploadedBy: string;
  createdAt: string;
}

/** A stage of a lot with the factory's report, as the asker may see it. */
export interface StageReport {
  stage: number;
  /** locked: the stage has not opened; progress: the factory is working on it; ok: confirmed and closed. */
  status: "locked" | "progress" | "ok";
  level: number;
  /** The asker may not read it yet: a buyer reads a report once the factory has confirmed it. */
  hidden: boolean;
  data: Record<string, string>;
  note: string;
  trail: TrailEntry[];
  files: OrderFile[];
  /** Cutting only. A buyer gets the confirmed ones, also while cutting goes on. */
  lays: Lay[];
  discrepancy: Discrepancy | null;
}

export type EventKind = "order_created" | "stage_closed" | "plan_changed" | "lot_split" | "approved" | "discrepancy" | "answered" | "mediated" | "resolved" | "verified" | "order_cancelled" | "rated";
/** A line of an order's change history. */
export interface OrderEvent {
  id: string;
  kind: EventKind;
  /** The lot's code; "" when it is about the whole order. */
  lot: string;
  /** -1 when it is not about one stage. */
  stage: number;
  oldValue: string;
  newValue: string;
  /** A person's own words. */
  reason: string;
  side: "buyer" | "maker" | "staff" | "system";
  author: string;
  at: string;
}
export const SIDE_NAME: Record<OrderEvent["side"], string> = { buyer: "Buyer", maker: "Factory", staff: "B2Tex", system: "B2Tex" };

/** GET /api/orders */
export interface OrderList {
  orders: Order[];
}
/** GET /api/orders/{code}. `files`: the shared documents, and the stage files the asker may see. */
export interface OrderDetails {
  order: Order;
  files: OrderFile[];
  events: OrderEvent[];
}
/** GET /api/orders/{code}/lots/{lot}. `reports`: one per stage, in order. */
export interface LotDetails {
  order: Order;
  lot: Lot;
  reports: StageReport[];
  events: OrderEvent[];
}

export const orderFileUrl = (code: string, f: { id: string }, download = false) => `/api/orders/${encodeURIComponent(code)}/files/${f.id}${download ? "?download=1" : ""}`;

/* ---------- dates ---------- */

const DAY = 86_400_000;
/** Whether the text is a day that exists, as "2027-01-15". */
export const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;
export const addDays = (day: string, n: number) => new Date(Date.parse(day + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / DAY);
/** Today in Tashkent (UTC+5), where the factories are. */
export const today = () => new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);

/** The planned end of each stage for a lot that starts on `start` and takes `days` in all. */
export function planFrom(start: string, days: number): string[] {
  const total = STAGE_DAYS.reduce((a, b) => a + b, 0);
  let passed = 0;
  return STAGE_DAYS.map((d, i) => {
    passed += d;
    // At least a day for each stage, however short the lead time.
    return addDays(start, Math.max(i + 1, Math.round((days * passed) / total)));
  });
}
