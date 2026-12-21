/**
 * What the dashboards show beyond the lists they already load (requests,
 * tenders, orders): one summary per panel, counted on the server.
 * GET /api/dashboard answers with the one of the signed-in user's panel.
 */
import type { CertificateState } from "./certificates";
import type { Stage } from "./backend";
import type { MakerStatus } from "./types";

/** A manufacturer's own figures. */
export interface MakerSummary {
  /** Buyer companies that have opened the factory's passport: in all, and in the last 30 days. */
  opened: { total: number; recent: number };
  /** The trust rating, 0 to 100; null while there is none. */
  rating: number | null;
  certificates: {
    /** Confirmed by B2Tex and not expired. */
    valid: number;
    /** Returned for correction, expired or expiring soon. */
    attention: number;
    /** The first of those, to name it. */
    first: { name: string; state: CertificateState } | null;
  };
  /** Passport edits that are not published yet ("" for none). */
  change: "" | "draft" | "sent" | "returned";
  /** The application for verification or audit that B2Tex is working on. */
  request: { ask: "verification" | "audit"; stage: Stage } | null;
  /** What the factory can apply for now. */
  canApplyFor: ("verification" | "audit")[];
}

/** What waits for B2Tex staff, by the screen it is handled on. */
export interface AdminWaiting {
  /** Applications from the website that nobody has decided. */
  waitlist: number;
  /** Open applications for verification or audit. */
  verification: number;
  /** Passport edits sent for moderation. */
  changes: number;
  /** Documents and photos to check. */
  files: number;
  certificates: number;
  /** Token packs waiting for their payment to be confirmed. */
  topups: number;
  /** People waiting for a password link. */
  passwords: number;
  /** Stand requests of manufacturers on partner events. */
  stands: number;
  /** Discrepancies on orders that B2Tex has not written on yet. */
  orders: number;
  /** The factory whose passport edits, and whose files, have waited longest: its code ("" for none). */
  changesAt: string;
  filesAt: string;
}

export interface AdminSummary {
  factories: {
    basic: number;
    verified: number;
    audited: number;
    blocked: number;
    /** In the last 30 days: registered, verified, audited. */
    joined: number;
    verifiedLately: number;
    auditedLately: number;
  };
  buyers: { total: number; joined: number };
  /** Factories that are not blocked, per region key ("" for none): [basic, verified, audited]. */
  regions: Record<string, [number, number, number]>;
  waiting: AdminWaiting;
  /** Buyer requests sent in the last 90 days: in all, and the factories that got the most. */
  requests: { total: number; top: { code: string; name: string; region: string; makerStatus: MakerStatus; count: number }[] };
  /** Tenders that take proposals or wait for the buyer's decision; `deciding` are the latter. */
  tenders: { open: number; deciding: number };
  /** Orders started this year (cancelled ones left out), their value in US dollars, and how many are in work now. */
  orders: { year: number; started: number; value: number; running: number };
  /** Tokens this month: added in all, of them bought and given as a bonus, and spent. */
  tokens: { issued: number; bought: number; bonus: number; spent: number };
}
