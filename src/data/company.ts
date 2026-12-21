/**
 * A buyer company's own profile (Buyer → My company): what /api/company
 * returns and takes. Shared by the server, which checks and stores it, the
 * buyer's form and the buyer's card in Admin → Buyers.
 *
 * The profile is saved at once, without moderation. Every save is kept in the
 * company's change history, which the company and B2Tex staff read.
 */
import { DIRS } from "./reference";
import type { Direction } from "./types";

/** What kind of buyer the company is. */
export const BUYER_TYPES = ["Retail", "Buyer", "Clothing brand", "Agent"] as const;
export type BuyerType = (typeof BUYER_TYPES)[number];

/** What a company can say it buys: the same list factories choose their specialisation from. */
export const BUYING: [Direction, string][] = DIRS;

/** The company's profile, as the form holds it. */
export interface CompanyProfile {
  name: string;
  /** One of BUYER_TYPES, or "" when not said. */
  buyerType: string;
  country: string;
  city: string;
  /** With its scheme: https://novatex.example */
  website: string;
  phone: string;
  /** @name */
  telegram: string;
  whatsapp: string;
  about: string;
  /** Keys of BUYING. */
  buying: string[];
}

/** The signed-in person, as far as this form changes them. The email is the sign-in and is not changed here. */
export interface CompanyPerson {
  name: string;
  position: string;
  email: string;
}

/** The fields of a profile that one save can change, with their labels: the company's, then the person's. */
export const PROFILE_FIELDS: [keyof CompanyProfile | "personName" | "personPosition", string][] = [
  ["name", "Company name"],
  ["buyerType", "Company type"],
  ["country", "Country"],
  ["city", "City"],
  ["website", "Website"],
  ["phone", "Phone"],
  ["telegram", "Telegram"],
  ["whatsapp", "WhatsApp"],
  ["about", "About the company"],
  ["buying", "What the company buys"],
  ["personName", "Contact person"],
  ["personPosition", "Position"],
];
export type ProfileField = (typeof PROFILE_FIELDS)[number][0];
export const profileLabel = (field: string) => PROFILE_FIELDS.find(([key]) => key === field)?.[1] ?? field;

/** One save of the profile: what changed, from what to what. */
export interface CompanyChange {
  id: string;
  at: string;
  by: string;
  /** Why, in the words of the person who saved. */
  reason: string;
  changes: { field: ProfileField; from: string; to: string }[];
}

/** GET and POST /api/company */
export interface CompanyDetails {
  /** The company's public number, e.g. B-2001. */
  code: string;
  company: CompanyProfile;
  person: CompanyPerson;
  /** Newest first. */
  changes: CompanyChange[];
}

export const COMPANY_RULES = {
  nameMax: 160,
  placeMax: 80,
  websiteMax: 200,
  phoneMax: 40,
  aboutMax: 1000,
  personMax: 100,
  reasonMax: 300,
};

/** "basic,home" as the names a person reads: "Basic knitwear, Bed linen". Keys that are not on the list are left out. */
export const buyingNames = (keys: string[]) => BUYING.filter(([key]) => keys.includes(key)).map(([, name]) => name);
