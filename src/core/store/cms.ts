"use client";
/**
 * Admin content collections (the prototype's CMS engine data):
 * StockPlace merchants, logistics companies, vacancies, CVs. (Token wallets
 * and their ledger, the certificates factories send for a check, the events,
 * the news and the Gold Base are real data now: see modules/tokens,
 * modules/certificates, modules/events, modules/news and modules/gold.)
 *
 * Model metadata (labels, fields, statuses, child table schemas) is static and
 * exported as CMS_MODELS; items and custom fields are editable state.
 * Child table rows live in useRecordTables (keyed by record id).
 *
 * ucode: one table per collection; custom fields map to ucode's dynamic fields.
 */
import { create } from "zustand";
import CMS_SEED from "@/data/seed/CMS.json";
import CF_SEED from "@/data/seed/CF.json";

export type CmsKey = "merch" | "logi" | "hunt" | "cvs";

/** Field definition: [key, label, type, options|null, showInTable?, required?] */
export type CmsField = [string, string, string?, (string[] | null)?, (number | null)?, (number | null)?];

/** Child table schema: label (singular), title, fields [key, label, type?, options?] */
export interface CmsRelSchema {
  l: string;
  t: string;
  f: [string, string, string?, string[]?][];
}

export interface CmsModel {
  key: CmsKey;
  view: string;
  l: string;
  head?: string;
  pre: string;
  n0: number;
  tk: string; // title field
  sk: string; // status field
  cf?: string; // custom-field group
  ico?: string;
  modes?: string[];
  def?: string;
  dlab?: string;
  dk?: string;
  d0k?: string;
  cdk?: string;
  gk?: string;
  gopts?: string[];
  st: string[];
  f: CmsField[];
  rel?: Record<string, CmsRelSchema>;
}

export interface CmsItem {
  id: string;
  cf?: Record<string, unknown>;
  hist?: [string, string, string][];
  [field: string]: unknown;
}

/** Custom field definition (Settings → Custom fields). */
export interface CustomField {
  n: string; // label
  k: string; // slug
  t: string; // text | number | date | select | area | url
  o: string; // comma separated options
  req: "Yes" | "No";
  tbl: "Yes" | "No";
}

type Seed = Record<CmsKey, CmsModel & { items: CmsItem[] }>;
const seed = CMS_SEED as unknown as Seed;

export const CMS_MODELS = Object.fromEntries(
  Object.entries(seed).map(([k, v]) => {
    const { items: _items, ...model } = v;
    void _items;
    return [k, model];
  })
) as Record<CmsKey, CmsModel>;

interface CmsState {
  items: Record<CmsKey, CmsItem[]>;
  fields: Record<string, CustomField[]>;
  upsert: (key: CmsKey, item: CmsItem) => void;
  remove: (key: CmsKey, id: string) => void;
  patch: (key: CmsKey, id: string, patch: Partial<CmsItem>) => void;
  setFields: (group: string, fields: CustomField[]) => void;
}

export const useCms = create<CmsState>()((set) => ({
  items: Object.fromEntries(Object.entries(seed).map(([k, v]) => [k, v.items])) as Record<CmsKey, CmsItem[]>,
  fields: CF_SEED as Record<string, CustomField[]>,
  upsert: (key, item) =>
    set((s) => {
      const list = s.items[key];
      const i = list.findIndex((x) => x.id === item.id);
      // New records go first, like the prototype (unshift); edits stay in place.
      const next = i > -1 ? list.map((x, j) => (j === i ? item : x)) : [item, ...list];
      return { items: { ...s.items, [key]: next } };
    }),
  remove: (key, id) => set((s) => ({ items: { ...s.items, [key]: s.items[key].filter((x) => x.id !== id) } })),
  patch: (key, id, p) =>
    set((s) => ({ items: { ...s.items, [key]: s.items[key].map((x) => (x.id === id ? { ...x, ...p } : x)) } })),
  setFields: (group, fields) => set((s) => ({ fields: { ...s.fields, [group]: fields } })),
}));

/** Reads one collection. */
export const useCmsItems = (key: CmsKey) => useCms((s) => s.items[key]);

/** Next id for a collection, e.g. "RQ-2309". Uses the max existing number to avoid collisions. */
export const nextCmsId = (key: CmsKey) => {
  const m = CMS_MODELS[key];
  const nums = useCms.getState().items[key].map((x) => Number(String(x.id).split("-").pop()) || 0);
  return `${m.pre}-${Math.max(m.n0, ...nums) + 1}`;
};
