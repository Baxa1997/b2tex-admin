/**
 * Factories as other companies see them: in the buyer's catalog, on the
 * production map and in the passport pop-up. Shapes of what /api/factories
 * returns, shared by the server and the screens.
 *
 * Buyer anonymity is kept on the server: until a buyer company opens a
 * factory's passport, the answer holds no name, contacts or export markets, so
 * there is nothing for the screen to hide.
 */
import type { Audit } from "./audit";
import type { Company } from "./backend";
import type { Sections } from "./passport";
import type { Direction, MakerStatus, RegionKey } from "./types";

/** What opening one factory's passport costs a buyer, in tokens. */
export const UNLOCK_PRICE = 3;

/** What every signed-in user may know about a listed factory. */
export interface FactorySummary {
  /** Public number, e.g. T-2041. It is also the factory's name while hidden. */
  code: string;
  /** null while hidden from this buyer. */
  name: string | null;
  /** This buyer company has opened the factory's full passport. Always false for other panels. */
  unlocked: boolean;
  makerStatus: MakerStatus;
  direction: Direction | "";
  region: RegionKey | "";
  city: string;
  foundedYear: number | null;
  employees: number | null;
  capacity: string;
  moq: string;
  leadTime: string;
  productionLines: number | null;
  capacityReserve: string;
  languages: string;
  /** Names of the certificates on the published passport. */
  certificates: string[];
  /** Export markets; null while hidden from this buyer. */
  exportCountries: string[] | null;
  /** Trust rating, 0-100; null when the factory has no audit values yet. */
  rating: number | null;
  /** What buyers gave its completed orders on average, 1 to 5 with one decimal; null while none is rated. */
  buyerRating: number | null;
  /** How many of its orders buyers have rated. */
  ratedOrders: number;
  /** When B2Tex confirmed the capacity and when the audit was passed ("" when unknown). */
  verifiedAt: string;
  auditedAt: string;
  joinedAt: string;
}

/** A published photo of a factory. The picture is at /api/files/{id}. */
export interface FactoryPhoto {
  id: string;
  title: string;
  createdAt: string;
}

/** The full published passport, for a buyer company that has opened it. */
export interface FactoryPassport {
  company: Company;
  sections: Sections;
  /** IECA grades set by the moderator, by module letter. */
  iecaGrades: Record<string, string>;
  /** Confirmed values only: what the factory declared and has not been confirmed is left out. */
  audit: Audit;
  photos: FactoryPhoto[];
}

/** GET /api/factories */
export interface FactoryList {
  factories: FactorySummary[];
}

/** GET /api/factories/{code}; `passport` is null until the buyer opens it. */
export interface FactoryDetails {
  factory: FactorySummary;
  passport: FactoryPassport | null;
}

/** "4.6 / 5 · 3 orders", or null while no order is rated. */
export const buyerRatingText = (f: { buyerRating: number | null; ratedOrders: number }) => (f.buyerRating == null ? null : `${f.buyerRating.toFixed(1)} / 5 · ${f.ratedOrders === 1 ? "1 order" : `${f.ratedOrders} orders`}`);

/** The name to show: the company's, or "Factory T-2041" while it is hidden. */
export const factoryName = (f: { code: string; name: string | null }) => f.name ?? `Factory ${f.code}`;
