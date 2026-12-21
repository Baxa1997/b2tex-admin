/**
 * Formatting and date helpers shared by every module.
 * Ported from the prototype (fmt, usd, BASE, dt, pd, fd, sl, strip).
 *
 * All sample data is dated relative to BASE ("today" of the demo). When real
 * data comes from ucode, replace BASE with `new Date()`.
 */

export const BASE = new Date(2026, 11, 10);

/** 12345 -> "12,345" */
export const fmt = (n: number | string) => Number(n).toLocaleString("en-US");

/** 12345.6 -> "$12,346" */
export const usd = (n: number) => "$" + fmt(Math.round(n));

const pad = (n: number) => String(n).padStart(2, "0");

/** Date -> "YYYY-MM-DD" */
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** BASE + n days as "YYYY-MM-DD" (dt(0) is today). */
export const dt = (n: number) => {
  const d = new Date(BASE);
  d.setDate(d.getDate() + n);
  return isoDate(d);
};

/** "YYYY-MM-DD" -> Date (local time). */
export const pd = (s: string) => {
  const [y, m, d] = String(s).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

/** Short month names. Fixed here because browsers differ (some print "Sept"). */
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "YYYY-MM-DD" -> "10 Dec 2026" ("—" when empty). */
export const fd = (s?: string | null) => {
  if (!s) return "—";
  const d = pd(s);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

/** "YYYY-MM-DD" -> "10 Dec" */
export const fdShort = (s?: string | null) => {
  if (!s) return "—";
  const d = pd(s);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};

/** Days from today (BASE) to the given date; negative = in the past. */
export const daysFromToday = (s: string) => Math.round((pd(s).getTime() - pd(dt(0)).getTime()) / 864e5);

/** URL slug: "TN-1187" -> "tn-1187" */
export const sl = (s: string | number) =>
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Strips HTML tags and collapses whitespace. */
export const strip = (h: string) =>
  String(h)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Joins class names, skipping falsy values. */
export const cx = (...c: Array<string | false | null | undefined | 0>) => c.filter(Boolean).join(" ");

/**
 * Deterministic hash + pseudo random generator, identical to the prototype's
 * `hsh` / `rnd`, so generated sample data matches the prototype exactly.
 */
export const hsh = (s: string | number) => {
  let h = 7;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
};
export const rnd = (seed: number) => {
  let x = seed >>> 0 || 1;
  return () => (x = (x * 1664525 + 1013904223) >>> 0) / 4294967296;
};
