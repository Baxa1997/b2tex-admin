/**
 * Small helpers of the content engine: view slugs, status tones, value
 * coercion, wallet balances and record names.
 */
import { useCms, CMS_MODELS, type CmsItem, type CmsKey } from "@/core/store/cms";
import { ADMIN_FACTORIES } from "@/data/reference";
import type { Tone } from "@/data/types";
import { href } from "@/core/route";
import type { ToneFn } from "./types";

/** URL view slug of each collection (prototype view key → slug). */
export const CMS_VIEW: Record<CmsKey, string> = {
  merch: "stock",
  logi: "logistics",
  hunt: "hunt",
  cvs: "hunt",
};

/** Admin URL of a collection list or of one record. */
export const cmsHref = (key: CmsKey, id?: string) => (id ? href("admin", CMS_VIEW[key], id) : href("admin", CMS_VIEW[key]));

/** Value → display string ("" for null/undefined). */
export const str = (v: unknown) => (v == null ? "" : String(v));
/** Value → number (0 when empty or not numeric). */
export const num = (v: unknown) => Number(v) || 0;

const TN =
  (m: Record<string, Tone>): ToneFn =>
  (v) =>
    m[str(v)] || "";

/** Publication statuses (logistics). */
export const T_PUB = TN({ Published: "ok", "On review": "wa", Suspended: "no", Draft: "nt", Scheduled: "wa", Archived: "nt" });

/** Pill tone of a status, per collection (the prototype's M.tone). */
export const CMS_TONE: Record<CmsKey, ToneFn> = {
  merch: TN({ Connected: "ok", Pending: "wa", "Sync error": "no", Disabled: "nt" }),
  logi: T_PUB,
  hunt: TN({ "On moderation": "wa", Open: "ok", "On hold": "nt", Closed: "nt" }),
  cvs: TN({ "On moderation": "wa", Active: "ok", Hidden: "nt", Hired: "" }),
};

/** Status value of a record. */
export const statusOf = (key: CmsKey, x: CmsItem) => str(x[CMS_MODELS[key].sk]);
/** Title value of a record. */
export const titleOf = (key: CmsKey, x: CmsItem) => str(x[CMS_MODELS[key].tk]);

/** Escapes text for HTML built as a string (iframe srcdoc only). */
export const esc = (s: unknown) =>
  str(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** Initials of the first two words: "Novatex Sp. z o.o." → "NS". */
export const initials2 = (s: unknown) =>
  str(s)
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0] || "")
    .join("");

/** Initials of all words, cut to two letters: "Anna Kowalska" → "AK". */
export const initials = (s: unknown) =>
  str(s)
    .split(" ")
    .map((w) => w[0] || "")
    .join("")
    .slice(0, 2);


/** Display name of a record id: any CMS record title, else a manufacturer name (the prototype's NM). */
export function recordName(id: string): string {
  const items = useCms.getState().items;
  for (const k of Object.keys(CMS_MODELS) as CmsKey[]) {
    const x = items[k]?.find((i) => i.id === id);
    if (x) return titleOf(k, x);
  }
  const f = ADMIN_FACTORIES.find((x) => x.id === id);
  return f ? f.name : id;
}

/**
 * Ids removed a moment ago (id → time). Their record page renders nothing
 * instead of "Item not found" while the app navigates back to the list.
 */
const deletedAt = new Map<string, number>();
export const markDeleted = (id: string) => deletedAt.set(id, Date.now());
export const justDeleted = (segment: string, same: (segment: string, id: string) => boolean) =>
  [...deletedAt].some(([id, t]) => Date.now() - t < 5000 && same(segment, id));
