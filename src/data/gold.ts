/**
 * The Gold Base: buyers outside the portal whom B2Tex found and keeps as
 * contacts (Admin → Gold Base). Audited manufacturers see what kind of buyer
 * each one is; a factory opens a contact for tokens and then reads the company
 * and how to reach it. Buyers never see the Gold Base. Shared by the screens
 * and the server.
 */

/** Tokens a factory pays to open one contact. Opened once, it stays open for the whole company. */
export const GOLD_PRICE = 5;

export const GOLD_SOURCES = ["manual", "import", "exhibition", "partner"] as const;
export type GoldSource = (typeof GOLD_SOURCES)[number];
export const SOURCE_NAME: Record<GoldSource, string> = { manual: "Added by hand", import: "CSV import", exhibition: "Exhibition", partner: "Partner" };

/** The fields of a contact that a form or a row of an imported file carries, with their labels. */
export const GOLD_FIELDS = [
  ["buyerType", "Buyer type"],
  ["country", "Country"],
  ["looksFor", "Looks for"],
  ["volume", "Annual volume"],
  ["company", "Company"],
  ["person", "Contact person"],
  ["title", "Job title"],
  ["email", "Email"],
  ["phone", "Phone"],
  ["website", "Website"],
] as const;
export type GoldField = (typeof GOLD_FIELDS)[number][0];
export type GoldValues = Record<GoldField, string>;

/** Longest texts the server keeps, and how many rows one import may bring. */
export const GOLD_RULES = { buyerType: 120, country: 60, looksFor: 160, volume: 40, company: 140, person: 100, title: 100, email: 160, phone: 40, website: 300, note: 600, fileName: 120, importRows: 200 };

/** A factory that has opened a contact (staff only). */
export interface GoldOpen {
  factory: { code: string; name: string };
  by: string;
  at: string;
}

export interface GoldContact {
  code: string;
  /** What every audited factory sees. */
  buyerType: string;
  country: string;
  looksFor: string;
  volume: string;
  /** The day B2Tex last checked the contact, "2026-12-10". */
  checkedOn: string;
  /** Whether the asking factory has opened it (always true for staff). */
  opened: boolean;
  /** The company and how to reach it: null until the factory has opened the contact. */
  company: string | null;
  person: string | null;
  title: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  /** A factory: when it opened the contact, and who of its people did. */
  openedAt?: string;
  openedBy?: string;
  /** Staff only. */
  shown?: boolean;
  source?: GoldSource;
  importFile?: string;
  note?: string;
  opens?: GoldOpen[];
  createdAt?: string;
  addedBy?: string;
  changedBy?: string;
}

/** GET /api/gold answers { contacts, price }. */
export interface GoldList {
  contacts: GoldContact[];
  price: number;
}

/** What an import answers besides the list: how many rows were added, skipped as duplicates, and refused (with the row's number in the file and why). */
export interface GoldImportAnswer extends GoldList {
  added: number;
  duplicates: number;
  failed: { row: number; error: string }[];
}
