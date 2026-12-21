/**
 * Tenders: a buyer publishes what it wants made, factories answer with a
 * proposal, the buyer picks one. What /api/tenders returns, the lists and
 * limits both sides keep to, and the specification templates a tender is made
 * from. Shared by the server, which checks and stores, and the screens of all
 * three panels.
 *
 * How a tender goes:
 *   collecting  factories send and change proposals until the deadline; the
 *               buyer sees how many there are, not what they say
 *   review      after the deadline the buyer reads them, asks up to five
 *               factories for a sample, rejects with a reason, and picks one
 *   awarded     a winner is chosen; every other proposal is rejected
 *   closed      the buyer (or B2Tex staff) closed it without a winner
 */
import ROLES_SEED from "./seed/TZROLES.json";
import STANDARDS_SEED from "./seed/TZSTD.json";
import TEMPLATES_SEED from "./seed/TZT.json";
import type { MakerStatus, RegionKey, Tone } from "./types";

/**
 * Passport statuses whose factories may answer a tender. To let only audited
 * factories answer, leave "audited" alone here; the screens and the server
 * both read this list.
 */
export const ANSWER_STATUSES: readonly MakerStatus[] = ["verified", "audited"];

/**
 * B2Tex's fee on an awarded tender: this share of the winning price times the
 * quantity. The portal counts and shows it; nothing is charged here, because
 * no payment provider is connected.
 */
export const TENDER_FEE = 0.01;

/** What both sides and the forms keep to. */
export const TENDER_RULES = {
  /** Factories a buyer may ask for a sample in one tender. */
  maxShortlist: 5,
  /** Files a buyer may attach to a tender, and a factory to its proposal. */
  maxFiles: 6,
  /** Longest text of one field of the specification. */
  valueMax: 200,
  extraMax: 2000,
  commentMax: 1000,
  /** The deadline for proposals may be at most this many days ahead. */
  maxDays: 365,
  maxQuantity: 100_000_000,
};

/* ---------- specification templates ---------- */

export type TzFieldType = "text" | "number" | "select" | "date";

/** Template item: an input (field sections) or a requirement tile (checkbox sections). */
export interface TzItem {
  l: string;
  t?: TzFieldType;
  req?: number;
  v?: string;
  o?: string[];
  ph?: string;
  /** Checkbox sections: ticked by default. */
  on?: boolean;
}

export interface TzSection {
  n: string;
  d: string;
  /** f = fields, c = checkboxes */
  k: "f" | "c";
  items: TzItem[];
  /** 1 = the section that carries the tender's files and the extra requirements. */
  files?: number;
}

export interface TzTemplate {
  id: string;
  path: string[];
  lang: string;
  sizes: string;
  type: string;
  sec: TzSection[];
  /**
   * Goes up with every change staff make. The form sends back the version it
   * was filled in for, because its values are kept by position.
   */
  version?: number;
}

/** A template as B2Tex staff see it in Settings → Tender TZ templates. */
export interface AdminTemplate extends TzTemplate {
  version: number;
  /** Whether buyers can pick it for a new tender. */
  shown: boolean;
  changedAt: string;
  changedBy: string;
}

/**
 * The templates the portal ships with, one per product category. They are
 * what the ucode table `tender_template` starts with; after that the
 * templates live there and staff edit them (server/templates.ts).
 */
export const STARTING_TEMPLATES = TEMPLATES_SEED as TzTemplate[];

export const TEMPLATE_LANGS = ["English", "Russian", "Uzbek"] as const;

/** What a template may hold. */
export const TEMPLATE_RULES = {
  maxTemplates: 60,
  /** Levels of a category path, e.g. Home textile / Towels / Bath towel. */
  minLevels: 2,
  maxLevels: 4,
  nameMax: 80,
  maxSections: 20,
  maxItems: 40,
  labelMax: 120,
  hintMax: 200,
  maxOptions: 30,
  optionMax: 80,
};

/** Value of a field in the form: what was typed, else the template's own value, else its first choice. */
export const fieldValue = (values: Record<string, string>, si: number, ii: number, it: TzItem) => values[`${si}-${ii}`] ?? (it.v || (it.o ? it.o[0] : ""));
/** Whether a requirement is ticked in the form: as set, else as the template has it. */
export const isTicked = (checks: Record<string, boolean>, si: number, ii: number, it: TzItem) => checks[`${si}-${ii}`] ?? Boolean(it.on);

/* ---------- fixed lists ---------- */

export const COUNTRIES = ["Uzbekistan", "Kazakhstan", "Russia", "Poland", "Germany", "Türkiye", "UAE"] as const;
/** Social and eco standards a tender can ask for. */
export const STANDARDS = STANDARDS_SEED as string[];
/** The buyer's role in the order: [role, what it means]. */
export const BUYER_ROLES = ROLES_SEED as [string, string][];
export const SAMPLE_TYPES = ["Proto Sample", "Fit Sample", "PPS – pre-production sample", "Free sample", "Paid sample"] as const;
/** Payment terms a factory can offer. */
export const PROPOSAL_PAYMENTS = ["30/70", "50/50", "100% prepayment", "Postpay 30 days", "Letter of credit"] as const;
/** Reasons a buyer can give when it rejects a proposal; it may also write its own. */
export const REJECT_REASONS = ["Price above target", "Lead time too long", "Does not match the brief"] as const;
/** The reason every remaining proposal gets when the buyer picks a winner. */
export const OTHER_CHOSEN = "Another supplier was chosen";

/** What a buyer attaches to a tender, and a factory to its proposal: [slot, name]. */
export const TENDER_SLOTS: [string, string][] = [
  ["size_chart", "Size chart and measurement table"],
  ["patterns", "Patterns and references"],
];
export const PROPOSAL_SLOTS: [string, string][] = [
  ["presentation", "PDF presentation of the product"],
  ["photo", "Sample photo"],
  ["certificates", "Certificates"],
  ["costs", "Cost breakdown"],
];
export const slotName = (slot: string) => [...TENDER_SLOTS, ...PROPOSAL_SLOTS].find((s) => s[0] === slot)?.[1] ?? "Other file";

/** Other names a required certificate goes by on a factory's passport. */
const ALSO_KNOWN_AS: Record<string, string[]> = { BCI: ["better cotton"] };
/** Whether one of a factory's valid certificates is of the type a tender asks for. */
export const holdsCertificate = (required: string, held: string[]) => {
  const wanted = [required, ...(ALSO_KNOWN_AS[required] ?? [])].map((w) => w.toLowerCase());
  return held.some((name) => wanted.some((w) => name.toLowerCase().includes(w)));
};

/* ---------- payment of a tender ---------- */

/** post: after delivery, optionally within so many days; other: the buyer's own words. */
export const PAYMENT_KINDS = ["post", "30/70", "50/50", "other"] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];
export interface TenderPayment {
  kind: PaymentKind;
  /** post: days after delivery; null when not given. */
  days: number | null;
  /** other: the terms in the buyer's words. */
  text: string;
}
/** Payment terms as text: a fixed phrase, or the buyer's own words for "other". */
export const paymentText = (p: TenderPayment) => (p.kind === "post" ? (p.days ? `Post-payment, ${p.days} days` : "Post-payment") : p.kind === "other" ? p.text || "Other" : p.kind.replace("/", " / "));

/* ---------- stages and statuses ---------- */

export const TENDER_STAGES = ["collecting", "review", "awarded", "closed"] as const;
export type TenderStage = (typeof TENDER_STAGES)[number];
/** How a stage is named, and its colour. */
export const STAGE: Record<TenderStage, [string, Tone]> = {
  collecting: ["Collecting proposals", "wa"],
  review: ["Under review", ""],
  awarded: ["Winner chosen", "ok"],
  closed: ["Closed", "nt"],
};
/** The steps of a tender, as the progress strip shows them. A closed tender stops where it was. */
export const STAGE_STEPS = ["Published", "Collecting proposals", "Under review", "Winner chosen"];

export const PROPOSAL_STATUSES = ["sent", "shortlisted", "won", "rejected"] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];
/** How the buyer and B2Tex staff name a proposal's status. */
export const PROPOSAL_STATUS: Record<ProposalStatus, [string, Tone]> = {
  sent: ["Under review", ""],
  shortlisted: ["Sample requested", "wa"],
  won: ["Winner", "ok"],
  rejected: ["Rejected", "no"],
};

/** The steps of a factory's own proposal. */
export const MY_STEPS = ["Proposal sent", "Sample invitation", "Sample sent", "Winner"];
/** Where a factory's own proposal stands: [name, colour, step in MY_STEPS]. */
export function myStanding(mine: { status: ProposalStatus; sampleSentAt: string }, stage: TenderStage): [string, Tone, number] {
  if (mine.status === "won") return ["Winner", "ok", 4];
  if (mine.status === "rejected") return ["Rejected", "no", 0];
  if (stage === "closed") return ["Tender closed", "nt", 0];
  if (mine.status === "shortlisted") return mine.sampleSentAt ? ["Sample sent", "wa", 2] : ["Sample invitation", "wa", 1];
  return ["Proposal sent", "", 0];
}

/* ---------- what the API returns ---------- */

export interface SpecField {
  label: string;
  value: string;
  /** The buyer's own words. False for a value picked from the template's choices or left as the template had it. */
  typed: boolean;
}

export interface SpecSection {
  name: string;
  about: string;
  /** fields: labels with values; checks: the requirements the buyer ticked. */
  kind: "fields" | "checks";
  fields: SpecField[];
  checks: string[];
}

/** The specification of a tender, as it was published. */
export interface TenderSpec {
  /** Key of the template it was made from. */
  template: string;
  /** The category: ["Clothing and accessories", "Unisex", "Hoodie"]. */
  path: string[];
  sections: SpecSection[];
  /** Requirements the template does not have, in the buyer's words. */
  extra: string;
}

export interface TenderConditions {
  country: string;
  place: string;
  /** A link to the delivery address on a map. */
  mapUrl: string;
  standards: string[];
  /** The certificate a factory must hold to answer; "" for none. */
  certificate: string;
  payment: TenderPayment;
  sampleSend: boolean;
  sampleAddress: string;
  sampleMeet: boolean;
  sampleDeadlineAt: string;
  sampleTypes: string[];
  /** The buyer's role in the order. */
  role: string;
}

/** A tender in a list, as the asker may see it. */
export interface Tender {
  /** TN-0012 */
  code: string;
  /** The product's name, in the buyer's words. */
  title: string;
  category: string[];
  stage: TenderStage;
  quantity: number;
  /** Per piece, in US dollars, as text ("2.90"); "" when the buyer set none. */
  targetPrice: string;
  incoterms: string;
  /** Payment terms as text; the buyer's own words when `paymentTyped`. */
  payment: string;
  paymentTyped: boolean;
  /** The certificate a factory must hold to answer; "" for none. */
  certificate: string;
  /** Proposals are taken until this moment. */
  deadlineAt: string;
  createdAt: string;
  /** The buyer company. `code` only for B2Tex staff. */
  buyer: { code: string; name: string; country: string; role: string };
  /** How many proposals there are, and how many of them were asked for a sample. */
  proposals: number;
  shortlisted: number;
  /** Quantity times the winning price, or times the target price before a winner is chosen; null when there is no price. */
  value: number | null;
  /** The winning price per piece, for the buyer and B2Tex staff; "" for factories and before the award. */
  awardPrice: string;
  awardedAt: string;
  closedAt: string;
  closedBy: "buyer" | "staff" | "";
  /** A factory: where its own proposal stands, null when it has sent none. Always null for others. */
  mine: { status: ProposalStatus; sentAt: string; sampleSentAt: string } | null;
}

/** A file of a tender or of a proposal. The file itself is at /api/tenders/{code}/files/{id}. */
export interface TenderFile {
  id: string;
  /** What it is: see TENDER_SLOTS and PROPOSAL_SLOTS. */
  slot: string;
  fileName: string;
  mime: string;
  /** Bytes. */
  size: number;
  createdAt: string;
}

/** A factory's proposal. */
export interface Proposal {
  id: string;
  /**
   * The factory. A buyer sees its name only after opening its passport, as in
   * the catalog; `listed` is false when the factory is not on B2Tex any more
   * (shown to staff only).
   */
  factory: { code: string; name: string | null; unlocked: boolean; makerStatus: MakerStatus; city: string; region: RegionKey | ""; rating: number | null; listed: boolean };
  status: ProposalStatus;
  /** Per piece, in US dollars, as text ("2.84"). */
  unitPrice: string;
  /** 0 = not given. */
  moq: number;
  sampleLeadDays: number;
  bulkLeadDays: number;
  capacity: string;
  incoterms: string;
  payment: string;
  /** "2027-01-31", or "". */
  validUntil: string;
  /** Which sections of the specification the factory meets, one per section. */
  compliance: boolean[];
  comment: string;
  /** When the factory sent it or last changed it. */
  sentAt: string;
  /** The person who sent it: for the factory itself and B2Tex staff, "" for the buyer. */
  sentBy: string;
  rejectReason: string;
  sampleRequestedAt: string;
  sampleSentAt: string;
  sampleNote: string;
  files: TenderFile[];
}

/** GET /api/tenders */
export interface TenderList {
  tenders: Tender[];
}

/** Why a factory cannot send or change a proposal: the tender no longer takes them, its passport status, a missing certificate, the buyer is not on B2Tex. */
export type AnswerBlock = "" | "closed" | "status" | "certificate" | "buyer";

/** GET /api/tenders/{code} */
export interface TenderDetails {
  tender: Tender;
  spec: TenderSpec;
  conditions: TenderConditions;
  /** The buyer's files. */
  files: TenderFile[];
  /**
   * The proposals: for the buyer once the deadline has passed, and for B2Tex
   * staff. null while they are sealed, and always for factories.
   */
  proposals: Proposal[] | null;
  /** A factory: its own proposal, or null. Always null for others. */
  mine: Proposal | null;
  /** A factory: why it cannot answer now; "" when it can. */
  cannotAnswer: AnswerBlock;
  /** Why the tender was closed, for the buyer and B2Tex staff. */
  closeReason: string;
  /** The code of the order the award led to, for the buyer, the winner and B2Tex staff ("" when there is none). */
  order: string;
}

/** What the "new tender" form sends (POST /api/tenders). */
export interface NewTender {
  template: string;
  /** The template's version the form was filled in for; a tender is refused when staff have changed the template since. */
  templateVersion?: number;
  /** Values of the specification's fields by "<section>-<item>"; one left out keeps the template's value. */
  values: Record<string, string>;
  /** Requirements ticked or unticked by "<section>-<item>"; one left out stays as the template has it. */
  checks: Record<string, boolean>;
  extra: string;
  quantity: string;
  targetPrice: string;
  /** "2026-12-27T18:00", Tashkent time. */
  deadline: string;
  incoterms: string;
  country: string;
  place: string;
  mapUrl: string;
  standards: string[];
  certificate: string;
  payment: { kind: string; days: string; text: string };
  sampleSend: boolean;
  sampleAddress: string;
  sampleMeet: boolean;
  /** "2027-01-10T18:00", Tashkent time, or "". */
  sampleDeadline: string;
  sampleTypes: string[];
  role: string;
}

/** What a factory's proposal form sends (POST /api/tenders/{code}, action "propose"). */
export interface NewProposal {
  price: string;
  moq: string;
  sampleLeadDays: string;
  bulkLeadDays: string;
  capacity: string;
  incoterms: string;
  payment: string;
  validUntil: string;
  compliance: boolean[];
  comment: string;
}

export const tenderFileUrl = (code: string, f: { id: string }, download = false) => `/api/tenders/${encodeURIComponent(code)}/files/${f.id}${download ? "?download=1" : ""}`;

/* ---------- money ---------- */

/** A price per piece as it is stored: digits, with up to three after the point. */
export const PRICE = /^\d{1,7}(\.\d{1,3})?$/;
/** What a person typed as a price ("2,84", " $2.84 ") as stored text, or "" when it is not a price above zero. */
export function toPrice(v: unknown): string {
  const t = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim().replace(/^\$\s*/, "").replace(",", ".") : "";
  return PRICE.test(t) && Number(t) > 0 ? t : "";
}
/** 2.9 -> "$2.90", 0.125 -> "$0.125", 116000 -> "$116,000.00" */
export const money = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
/** A stored price as shown: "2.9" -> "$2.90"; "" stays "". */
export const priceText = (p: string) => (p ? money(Number(p)) : "");

/* ---------- time ---------- */

// Deadlines are entered and shown in Tashkent time, whatever the reader's own clock: UTC+5, with no summer time.
const TASHKENT_MS = 5 * 3_600_000;

/** A moment as Tashkent's calendar shows it: { date: "2026-12-27", time: "18:00" }; empty texts for no moment. */
export function inTashkent(iso: string): { date: string; time: string } {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return { date: "", time: "" };
  const s = new Date(t + TASHKENT_MS).toISOString();
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
}

/** "2026-12-27T18:00" in Tashkent time as an ISO moment; "" when the text is not a date and time. */
export function fromTashkent(local: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return "";
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - TASHKENT_MS;
  if (Number.isNaN(t)) return "";
  const iso = new Date(t).toISOString();
  // 31 February and the like roll over into another day: refuse them.
  const back = inTashkent(iso);
  return `${back.date}T${back.time}` === local ? iso : "";
}

/** A moment as the form's date-and-time field holds it, in Tashkent time. */
export const toLocalInput = (iso: string) => {
  const { date, time } = inTashkent(iso);
  return date ? `${date}T${time}` : "";
};
