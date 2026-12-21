/**
 * TexHunter records as read from the shared CMS collections "hunt"
 * (vacancies) and "cvs". The admin CMS edits them; the client panels read
 * them and makers add vacancies that go to moderation.
 */
import type { CmsItem } from "@/core/store/cms";

export interface Vacancy {
  id: string;
  t: string;
  co: string;
  city: string;
  type: string;
  sal: string;
  exp: string;
  d0: string;
  until: string;
  st: string;
}

export interface Cv {
  id: string;
  n: string;
  pos: string;
  city: string;
  yrs: number;
  sal: string;
  skills: string;
  d: string;
  st: string;
}

const s = (v: unknown) => (v == null ? "" : String(v));

export const asVacancy = (x: CmsItem): Vacancy => ({
  id: x.id,
  t: s(x.t),
  co: s(x.co),
  city: s(x.city),
  type: s(x.type),
  sal: s(x.sal),
  exp: s(x.exp),
  d0: s(x.d0),
  until: s(x.until),
  st: s(x.st),
});

export const asCv = (x: CmsItem): Cv => ({
  id: x.id,
  n: s(x.n),
  pos: s(x.pos),
  city: s(x.city),
  yrs: Number(x.yrs) || 0,
  sal: s(x.sal),
  skills: s(x.skills),
  d: s(x.d),
  st: s(x.st),
});

export const EMPLOYMENT = ["Full-time", "Part-time", "Shift work", "Contract"];
export const EXPERIENCE = ["No experience", "1–3 years", "3–5 years", "5+ years"];

/** The signed-in maker's company in the prototype's sample data. */
export const MY_COMPANY = "Samarkand Basic Wear";
