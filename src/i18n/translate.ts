/**
 * English-source translator ported from the prototype.
 *
 * The dictionary maps an English string to [Russian, Uzbek]. Lookups try, in
 * order: exact match, number/date templates ("{0} items"), {s}/{t} patterns,
 * punctuation-trimmed match, then splitting on separators (" · ", ": ", ...).
 *
 * Write UI text in plain English. When a string mixes values and words, build
 * it as ONE string (`${n} items`) so it matches the "{0} items" template.
 */
import DICT from "./dictionary.json";

export type Lang = "en" | "ru" | "uz";
export const LANGS: [Lang, string][] = [
  ["en", "English"],
  ["ru", "Русский"],
  ["uz", "O‘zbekcha"],
];

const D = DICT as unknown as Record<string, [string, string]>;
const REV: Record<string, string> = {};
for (const [en, [ru, uz]] of Object.entries(D)) {
  REV[ru] = REV[ru] || en;
  REV[uz] = REV[uz] || en;
}

// "Sept" is how current browsers abbreviate September in en-GB ("5 Sept 2026").
const MO = "Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const NUM = new RegExp(
  "\\b\\d{1,2} (?:" + MO + ")(?: \\d{4})?\\b|\\b(?:" + MO + ") \\d{1,2}(?:, \\d{4})?\\b|\\d+(?:[.,]\\d+)*",
  "g"
);
const MS: Record<"ru" | "uz", string[]> = {
  ru: ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
  uz: ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"],
};
const SEP = [" · ", " — ", " – ", " / ", ": ", ", ", " | "];

const PAT: [RegExp, string, string[]][] = Object.keys(D)
  .filter((k) => /\{[st]\}/.test(k))
  .map((k): [RegExp, string, string[]] => {
    const names: string[] = [];
    const re = new RegExp(
      "^" +
        k
          .replace(/[.*+?^$()|[\]\\]/g, "\\$&")
          .replace(/\\?\{([st])\\?\}/g, (_, n: string) => {
            names.push(n);
            return "(.+?)";
          }) +
        "$"
    );
    return [re, k, names];
  })
  // Most specific pattern first ("Edit · {s}" before "Edit {s}"), so dictionary order does not matter.
  .sort((a, b) => b[1].replace(/\{[st]\}/g, "").length - a[1].replace(/\{[st]\}/g, "").length);

/** Maps a translated string back to its English source (identity if unknown). */
export const orig = (s: string) => (D[s] ? s : REV[s] || s);

export function createTranslator(lang: Lang) {
  const look = (s: string): string | null => {
    if (lang === "en") return D[s] ? s : null;
    const r = D[s];
    return r ? r[lang === "ru" ? 0 : 1] : null;
  };
  const lm = (x: string) =>
    lang === "en" || !/[A-Za-z]/.test(x)
      ? x
      : x
          .replace(new RegExp("\\b(" + MO + ")\\b"), (m) => MS[lang][MONTHS.indexOf(m.slice(0, 3))])
          .replace(
            /^((?:янв|фев|мар|апр|мая|июн|июл|авг|сен|окт|ноя|дек|yan|fev|mar|apr|may|iyn|iyl|avg|sen|okt|noy|dek)) (\d{1,2})(?:, (\d{4}))?$/,
            (_, a: string, b: string, c?: string) => b + " " + a + (c ? " " + c : "")
          );
  const tpl = (s: string): string | null => {
    const ns: string[] = [];
    const k = s.replace(NUM, (x) => {
      ns.push(x);
      return "{" + (ns.length - 1) + "}";
    });
    if (!ns.length) return null;
    const r = look(k);
    return r == null ? null : r.replace(/\{(\d+)\}/g, (_, i: string) => lm(ns[+i]));
  };
  // Values captured by {s}/{t} are translated too (one level deeper, so " · " parts still split).
  const pat = (s: string, d: number): string | null => {
    for (const [re, k, names] of PAT) {
      const m = s.match(re);
      if (!m) continue;
      let r = look(k);
      if (r == null) return null;
      names.forEach((n, i) => {
        r = r!.replace("{" + n + "}", tx(m[i + 1], d + 1));
      });
      return r;
    }
    return null;
  };
  function tx(s: string, d = 0): string {
    if (lang === "en" || !/[A-Za-z]/.test(s)) return s;
    let r = look(s);
    if (r == null) r = tpl(s);
    if (r == null) r = pat(s, d);
    if (r != null) return r;
    const m = s.match(/^([^A-Za-z0-9]*)(.*?)([\s:.,!?→…*”)×]*)$/);
    if (m && m[2] && (m[1] || m[3])) {
      r = look(m[2]);
      if (r == null) r = tpl(m[2]);
      if (r == null) r = pat(m[2], d);
      if (r != null) return m[1] + r + m[3];
    }
    if (d < 3)
      for (const sep of SEP)
        if (s.includes(sep)) {
          const p = s.split(sep);
          const t = p.map((x) => tx(x, d + 1));
          if (t.some((x, i) => x !== p[i])) return t.join(sep);
        }
    return s;
  }
  return (s: string) => tx(s);
}
