/**
 * Requests between a buyer and a factory: what /api/requests returns and what
 * the request form holds. Shared by the server, which checks and stores them,
 * and the screens of all three panels.
 *
 * A request is free and has no escrow: the two sides agree terms in its chat
 * or wherever they like. The factory answers with an offer or declines. On an
 * offer the buyer can place an order in numbers (pieces, price a piece, days);
 * once the factory confirms them, an order starts in production tracking.
 */
import type { Tone } from "./types";

/**
 * new: sent, not answered; negotiating: the factory wrote back; offer: the factory sent terms;
 * ordering: the buyer placed an order on the offer and waits for the factory;
 * ordered: the factory confirmed it and an order started; declined: final.
 */
export const REQUEST_STATUSES = ["new", "negotiating", "offer", "ordering", "ordered", "declined"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** How each side names a status, and its colour. */
export const STATUS_FOR: Record<"buyer" | "maker", Record<RequestStatus, [string, Tone]>> = {
  buyer: { new: ["Sent", ""], negotiating: ["Negotiating", "wa"], offer: ["Offer received", "ok"], ordering: ["Order placed", "wa"], ordered: ["Order started", "ok"], declined: ["Declined", "no"] },
  maker: { new: ["New", ""], negotiating: ["Negotiating", "wa"], offer: ["Offer sent", "ok"], ordering: ["Order to confirm", "wa"], ordered: ["Order started", "ok"], declined: ["Declined", "no"] },
};

export const INCOTERMS = ["EXW", "FCA", "FOB", "CIF", "DAP", "DDP"] as const;
export const PAYMENTS = ["50/50", "100% prepayment", "30/70", "Own proposal"] as const;

/** The specification fields of the request form: [key, label, example]. The first one names the request. */
export const SPEC_FIELDS: [string, string, string][] = [
  ["product", "Product type", "e.g. basic T-shirt"],
  ["composition", "Fabric composition", "100% cotton"],
  ["density", "Fabric density", "180 gsm"],
  ["fabric", "Fabric type", "Single jersey"],
  ["sizes", "Size range", "S–XL"],
  ["perSize", "Quantity per size", "1,200 / 1,800 / …"],
  ["perColour", "Quantity per colour", ""],
  ["pantone", "Pantone", "19-4052 TCX"],
  ["print", "Print", ""],
  ["trims", "Trims", ""],
  ["label", "Garment label", ""],
  ["branding", "Branding", ""],
];
export type Spec = Record<string, string>;

/** Reasons a factory can give when it declines. */
export const DECLINE_REASONS = ["Quantity below our MOQ", "No capacity for these dates", "Not our specialisation"] as const;

/** What both sides and the form keep to. */
export const REQUEST_RULES = {
  /** Longest text of one specification field. */
  specMax: 200,
  messageMax: 2000,
  /** Files one side may attach to a request. */
  maxFiles: 5,
  /** The most pieces, and the longest production time in days, of an order placed on an offer. */
  maxQuantity: 100_000_000,
  maxLeadDays: 730,
};

export interface RequestOffer {
  price: string;
  leadTime: string;
  payment: string;
  note: string;
  at: string;
  by: string;
}

/**
 * The order a buyer placed on the factory's offer. The offer's price and lead
 * time are free text, so the order says them in numbers; it starts once the
 * factory has confirmed exactly these.
 */
export interface RequestOrder {
  /** Pieces. */
  quantity: number;
  /** US dollars a piece, as stored: "2.8". */
  unitPrice: string;
  /** Days from the start of the order to shipping. */
  leadDays: number;
  placedAt: string;
  placedBy: string;
  /** "" until the factory has confirmed. */
  confirmedAt: string;
  confirmedBy: string;
  /** The order it started, e.g. OR-0007; "" until the factory has confirmed. */
  code: string;
}

/** A request, as the asker may see it. */
export interface TradeRequest {
  /** RQ-0012 */
  code: string;
  status: RequestStatus;
  product: string;
  /** Total pieces counted from the quantities typed ("—" when there are none). */
  quantity: string;
  incoterms: string;
  payment: string;
  spec: Spec;
  /** catalog | map */
  source: string;
  createdAt: string;
  lastActivityAt: string;
  /** The factory. A buyer can send a request only after opening its passport, so the name is known. */
  factory: { code: string; name: string };
  /** The buyer company and the person who sent the request. */
  buyer: { name: string; country: string; contact: string };
  /** Messages the asker's side has not read yet (always 0 for B2Tex staff). */
  unread: number;
  declineReason: string;
  offer: RequestOffer | null;
  /** Set while the status is "ordering" or "ordered". */
  order: RequestOrder | null;
}

export interface RequestMessage {
  id: string;
  /** system: a line the portal wrote itself ("Offer sent"). */
  side: "buyer" | "maker" | "system";
  author: string;
  text: string;
  at: string;
}

/** A file attached to a request. The file itself is at /api/requests/{code}/files/{id}. */
export interface RequestFile {
  id: string;
  side: "buyer" | "maker";
  fileName: string;
  mime: string;
  /** Bytes. */
  size: number;
  uploadedBy: string;
  createdAt: string;
}

/** GET /api/requests */
export interface RequestList {
  requests: TradeRequest[];
}

/** GET /api/requests/{code} */
export interface RequestDetails {
  request: TradeRequest;
  messages: RequestMessage[];
  files: RequestFile[];
}

export const requestFileUrl = (code: string, f: { id: string }, download = false) => `/api/requests/${encodeURIComponent(code)}/files/${f.id}${download ? "?download=1" : ""}`;

/** The pieces in a quantity as the portal wrote it ("6,000 pcs" -> 6000), or 0. */
export const piecesIn = (quantity: string) => Number(quantity.replace(/[^\d]/g, "")) || 0;

/**
 * Total pieces from what was typed as quantities, e.g. "1,200 / 1,800 / 3,000" -> "6,000 pcs".
 * The first text that holds numbers is used; "—" when none does.
 */
export function totalQuantity(...parts: string[]): string {
  for (const p of parts) {
    const n = (p.match(/\d[\d,\s]*/g) || []).reduce((a, x) => a + (Number(x.replace(/[,\s]/g, "")) || 0), 0);
    if (n > 0) return `${n.toLocaleString("en-US")} pcs`;
  }
  return "—";
}
