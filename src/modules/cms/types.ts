/**
 * Types of the admin content engine (the prototype's CMS / cmFields / MR).
 * Collections, model metadata and custom field definitions live in the shared
 * store core/store/cms.ts; child tables in core/store/records.ts.
 */
import type { ReactNode } from "react";
import type { CmsItem, CmsKey } from "@/core/store/cms";
import type { Row } from "@/core/store/records";
import type { Tone } from "@/data/types";
import type { RecordTab } from "@/ui";

/** A normalised form/table field (the prototype's cmFields entry). */
export interface FieldDef {
  /** Key on the item (core) or in item.cf (custom). */
  k: string;
  /** Label. */
  n: string;
  /** text | number | date | select | area | url */
  t: string;
  /** Options of a select. */
  o: string[] | null;
  /** Shown as a table column. */
  tbl: boolean;
  required: boolean;
  /** Module field (false = custom field from Settings · Content). */
  core: boolean;
}

/** Data the model extras may read besides the record itself. */
export interface CmsCtx {
  items: Record<CmsKey, CmsItem[]>;
  /** Child rows of a record (empty when missing). */
  rows: (recordId: string, table: string) => Row[];
}

/**
 * Per-collection behaviour that was code in the prototype (functions are not
 * in CMS.json): subtitle, Kanban card values, avatar, badges, header meta and
 * stats, extra actions and tabs of the record card.
 */
export interface ModelExtras<T extends CmsItem = CmsItem> {
  sub?(x: T): string;
  bkv?(x: T, ctx: CmsCtx): [string, ReactNode][];
  av?(x: T): string;
  badges?(x: T): ReactNode;
  meta?(x: T, ctx: CmsCtx): [string, ReactNode][];
  stats?(x: T, ctx: CmsCtx): [ReactNode, ReactNode][];
  acts?(x: T): ReactNode;
  tabs?(x: T, ctx: CmsCtx): RecordTab[];
}

export type ToneFn = (status: unknown) => Tone;

/* ---------- item shapes (unchanged from the prototype) ---------- */

/** StockPlace merchant (CMS "merch"). */
export interface MerchantItem extends CmsItem {
  n: string;
  fac: string;
  shop: string;
  plan: string;
  prod: number | "";
  ord: number | "";
  gmv: number | "";
  d0: string;
  d: string;
  st: string;
}

/** Logistics company (CMS "logi"). */
export interface LogisticsItem extends CmsItem {
  n: string;
  type: string;
  modes: string;
  routes: string;
  city: string;
  phone: string;
  email: string;
  site: string;
  d0: string;
  until: string;
  st: string;
}

/** TexHunter vacancy (CMS "hunt"). */
export interface VacancyItem extends CmsItem {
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

/** TexHunter CV (CMS "cvs"). */
export interface CvItem extends CmsItem {
  n: string;
  pos: string;
  city: string;
  yrs: number | "";
  sal: string;
  skills: string;
  d: string;
  st: string;
}

