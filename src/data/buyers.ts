/**
 * Buyer companies as B2Tex staff see them: shapes of what /api/admin/buyers
 * returns, shared by the server and the Admin → Buyers screens.
 */
import type { CompanyChange, CompanyProfile } from "./company";
import type { TradeRequest } from "./requests";
import type { Tender } from "./tenders";
import type { AdminEntry, AdminTopUp } from "./tokens";
import type { Tone } from "./types";

/**
 * Invited: the company's account was created on approval, and nobody there has
 * set a password yet. Blocked: B2Tex has shut the company out.
 */
export const BUYER_STATUSES = ["Invited", "Active", "Blocked"] as const;
export type BuyerStatus = (typeof BUYER_STATUSES)[number];
export const BUYER_STATUS_TONE: Record<BuyerStatus, Tone> = { Invited: "wa", Active: "ok", Blocked: "no" };

/** A buyer company in the list. */
export interface Buyer {
  id: string;
  /** Public number, e.g. B-2001. */
  code: string;
  name: string;
  country: string;
  city: string;
  status: BuyerStatus;
  /** The company's first person: their name, or their email when no name is known. "" for a company without users. */
  contact: string;
  users: number;
  /** How many factory passports the company has opened. */
  opened: number;
  /** How many requests it has sent to factories. */
  requests: number;
  /** How many tenders it has published. */
  tenders: number;
  /** Its token balance. */
  tokens: number;
  createdAt: string;
  /** A sample company (see ucode/seed.mjs). */
  demo: boolean;
}

export interface BuyerUser {
  id: string;
  name: string;
  email: string;
  position: string;
  /** An administrator of the company: invites and removes its people (Users & roles). */
  manager: boolean;
  /** invited: has an invite link and has not set a password yet */
  state: "active" | "invited";
}

/** A factory passport the company has opened. */
export interface OpenedPassport {
  factory: { code: string; name: string };
  /** Who of the company opened it. */
  by: string;
  /** What it cost. */
  tokens: number;
  at: string;
}

/** What the company wrote when it applied on the website. */
export interface BuyerApplication {
  /** The application's id: /admin/waitlist/{id} shows it. */
  id: string;
  name: string;
  email: string;
  category: string;
  volume: string;
  phone: string;
  createdAt: string;
  decidedAt: string;
  decidedBy: string;
}

/** GET /api/admin/buyers/{code}: one buyer company with everything staff see about it. */
export interface BuyerDetails {
  buyer: Buyer;
  /** What the company says about itself in Buyer → My company. */
  profile: CompanyProfile;
  /** The saves of that profile, newest first: what changed, by whom and why. */
  changes: CompanyChange[];
  /** While the company is blocked: when, by whom and why. */
  block: { at: string; by: string; reason: string } | null;
  /** null for a company that did not come from the website's form. */
  application: BuyerApplication | null;
  users: BuyerUser[];
  /** Newest first. */
  opened: OpenedPassport[];
  requests: TradeRequest[];
  /** Newest first. */
  tenders: Tender[];
  wallet: { balance: number; credited: number; debited: number; entries: AdminEntry[]; topUps: AdminTopUp[] };
}

/** GET /api/admin/buyers */
export interface BuyerList {
  buyers: Buyer[];
}
