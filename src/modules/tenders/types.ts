/**
 * Types of the tenders module's own state: the draft of the "new tender" form.
 * What the API returns, and the specification templates, are in @/data/tenders.
 */
export type { TzFieldType, TzItem, TzSection, TzTemplate } from "@/data/tenders";

/** Step 3 of the form: the tender's terms, as the inputs hold them. */
export interface TzConditions {
  qty: string;
  /** Target price per piece, US dollars; may be empty. */
  price: string;
  /** "YYYY-MM-DDTHH:mm", Tashkent time. */
  dl: string;
  inco: string;
  country: string;
  place: string;
  map: string;
  std: Record<string, boolean>;
  cert: string;
  /** post | 30/70 | 50/50 | other */
  pay: string;
  payDays: string;
  payOther: string;
  smpSend: number;
  smpAddr: string;
  smpMeet: number;
  smpDl: string;
  smpType: Record<string, boolean>;
  role: string;
}

/** The draft of a new tender. */
export interface TzDraft {
  /** The user it belongs to: another user on the same browser starts a new one. */
  owner: string;
  tpl: string;
  /** The template's version the values were filled in for (see TzTemplate.version). */
  tv: number;
  /** Field values by "section-item". */
  v: Record<string, string>;
  /** Checkbox states by "section-item". */
  c: Record<string, boolean>;
  extra: string;
  /** Time the draft was last saved ("HH:MM"), empty when never saved. */
  saved: string;
  c3: TzConditions;
}
