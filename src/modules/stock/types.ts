import type { Tone } from "@/data/types";
import type { DirectionKey } from "@/ui";

/** Stock card status on the maker side. */
export type StockStatus = "Photos on moderation" | "Published" | "Unpublished";

/** A maker's Stock Place card (overstock or seconds lot). */
export interface StockCard {
  id: string;
  /** Product name */
  n: string;
  /** Quantity in stock with unit, e.g. "2,000 m" */
  q: string;
  /** Price per unit, e.g. "$3.70 / m" */
  p: string;
  /** Minimum order with unit */
  moq: string;
  /** Category (production direction label) */
  cat: string;
  views: number;
  st: StockStatus;
  c: Tone;
  /** Published, YYYY-MM-DD */
  d: string;
}

/** Stock Place deal paid through escrow. */
export interface EscrowDeal {
  id: string;
  item: string;
  /** Factory (seller) name */
  f: string;
  /** Buyer company */
  b: string;
  /** Amount, USD */
  amt: number;
  /** Escrow stage: index in ESC */
  st: number;
  /** Opened, YYYY-MM-DD */
  d0: string;
  /** Delivery due, YYYY-MM-DD */
  d: string;
  /** Placed by the signed-in buyer (listed in "My Stock Place orders"). */
  own?: boolean;
  /** Chat thread of the deal (defaults to the shared "stock" thread). */
  chat?: string;
  qty?: number;
  addr?: string;
}

/** Showroom shelf: category key -> [label, products [icon, name][]] */
export type Showroom = Record<string, [string, [DirectionKey, string][]]>;
