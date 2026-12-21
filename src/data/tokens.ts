/**
 * Tokens: what a company pays with for the paid actions of the portal. There
 * are two: a buyer company opening a factory's passport (UNLOCK_PRICE in
 * ./factories), and an audited factory opening a contact of the Gold Base
 * (GOLD_PRICE in ./gold).
 *
 * Every company has a wallet. Its balance is kept on the server, as the sum of
 * the company's rows in the ucode table `token_entry`; the browser only shows it.
 * Shapes of what /api/tokens and /api/admin/tokens return, shared by the server
 * and the screens.
 */
import type { Tone } from "./types";

/** The packs a company can ask for, and their prices. */
export const TOKEN_PACKS = [
  { tokens: 10, price: "$9" },
  { tokens: 30, price: "$24" },
  { tokens: 100, price: "$69" },
] as const;

/** Tokens a company gets once, when B2Tex approves its application. */
export const WELCOME_BONUS = 10;

/** How many top-up requests of one company may wait for payment at once. */
export const MAX_PENDING_TOPUPS = 3;

/** Why a balance changed. */
export type EntryKind = "welcome" | "unlock" | "contact" | "topup" | "adjust";

export const ENTRY_LABEL: Record<EntryKind, string> = {
  welcome: "Welcome bonus",
  unlock: "Passport opened",
  contact: "Gold Base contact opened",
  topup: "Token pack",
  adjust: "Correction by B2Tex",
};

/** One change of a balance. */
export interface TokenEntry {
  id: string;
  /** Above zero: tokens added. Below zero: tokens taken. */
  amount: number;
  kind: EntryKind;
  /** The code of what it is about: the factory (T-2041), the contact (GB-0001) or the top-up (TU-0001). "" for the others. */
  subject: string;
  /** The factory's name, the contact's company, the pack's price, or the reason B2Tex gave for a correction. */
  note: string;
  /** Who did it. A company is told only about its own people. */
  by: string;
  at: string;
}

export type TopUpStatus = "pending" | "paid" | "cancelled";

export const TOPUP_STATUS: Record<TopUpStatus, [string, Tone]> = {
  pending: ["Waiting for payment", "wa"],
  paid: ["Paid", "ok"],
  cancelled: ["Cancelled", "nt"],
};

/** A company's request for a pack. B2Tex adds the tokens once it has the payment. */
export interface TopUp {
  code: string;
  tokens: number;
  price: string;
  status: TopUpStatus;
  requestedBy: string;
  createdAt: string;
  decidedAt: string;
}

/** A company's wallet: GET /api/tokens answers { wallet }. */
export interface Wallet {
  balance: number;
  /** Newest first. */
  entries: TokenEntry[];
  topUps: TopUp[];
}

export interface WalletAnswer {
  wallet: Wallet;
}

/* ---------- for B2Tex staff ---------- */

/** The company a wallet belongs to. */
export interface WalletOwner {
  code: string;
  name: string;
  kind: "maker" | "buyer";
}

export interface AdminWallet {
  org: WalletOwner;
  balance: number;
  /** Everything ever added, and everything ever taken (as a number above zero). */
  credited: number;
  debited: number;
  /** When the balance last changed ("" when it never has). */
  lastAt: string;
}

export type AdminEntry = TokenEntry & { org: WalletOwner };
export type AdminTopUp = TopUp & { org: WalletOwner; decidedBy: string };

/** GET /api/admin/tokens: every wallet, the whole ledger and every top-up request. */
export interface AdminTokens {
  wallets: AdminWallet[];
  entries: AdminEntry[];
  topUps: AdminTopUp[];
}

/** "+10" or "−3", with a real minus sign. */
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
