"use client";
/**
 * Fields of a collection: module fields from CMS_MODELS plus the custom fields
 * defined in Settings · Content (the prototype's cmFields / cmVal / cmShow).
 */
import { useMemo, type ReactNode } from "react";
import { useCms, CMS_MODELS, type CmsItem, type CmsKey, type CustomField } from "@/core/store/cms";
import { ADMIN_FACTORIES } from "@/data/reference";
import { Pill } from "@/ui";
import { fd, fmt } from "@/lib/format";
import { CMS_TONE, str } from "./helpers";
import type { FieldDef } from "./types";

/** Manufacturer names (the prototype's AFAC). */
const factories = () => ADMIN_FACTORIES.map((f) => f.name);

/** Selects whose options come from other data (they were functions in the prototype). */
const OPTION_SOURCES: Partial<Record<CmsKey, Record<string, () => string[]>>> = {
  merch: { fac: factories },
  hunt: { co: factories },
};

/** Options of a custom select field ("a, b, c"). */
const splitOptions = (o: string) =>
  String(o || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/** All fields of a collection: core fields, then custom fields of its group. */
export function cmFields(key: CmsKey, custom: CustomField[] = []): FieldDef[] {
  const M = CMS_MODELS[key];
  const src = OPTION_SOURCES[key] || {};
  return [
    ...M.f.map((f) => ({
      k: f[0],
      n: f[1],
      t: f[2] || "text",
      o: f[3] ?? (src[f[0]] ? src[f[0]]() : null),
      tbl: !!f[4],
      required: !!f[5],
      core: true,
    })),
    ...(M.cf ? custom : []).map((c) => ({
      k: c.k,
      n: c.n,
      t: c.t,
      o: c.t === "select" ? splitOptions(c.o) : null,
      tbl: c.tbl === "Yes",
      required: c.req === "Yes",
      core: false,
    })),
  ];
}

const NO_FIELDS: CustomField[] = [];

/** Custom field definitions of a collection (re-renders when Settings changes them). */
export function useCustomFields(key: CmsKey) {
  const group = CMS_MODELS[key].cf;
  return useCms((s) => (group ? s.fields[group] : undefined)) || NO_FIELDS;
}

/** Fields of a collection, reactive to custom field changes. */
export function useCmsFields(key: CmsKey): FieldDef[] {
  const custom = useCustomFields(key);
  return useMemo(() => cmFields(key, custom), [key, custom]);
}

/** Value of a field on a record (custom values live in x.cf). */
export const cmVal = (x: CmsItem, F: FieldDef): unknown => (F.core ? x[F.k] : (x.cf || {})[F.k]);

/** Display of a field value in tables and the details card. */
export function cmShow(x: CmsItem, F: FieldDef, key: CmsKey): ReactNode {
  const v = cmVal(x, F);
  if (v == null || v === "") return <span className="mut">—</span>;
  const s = str(v);
  if (F.t === "date") return fd(s);
  if (F.k === CMS_MODELS[key].sk) return <Pill tone={CMS_TONE[key](s)}>{s}</Pill>;
  if (F.t === "number") return fmt(s);
  if (F.t === "url")
    return (
      <a href={s} target="_blank" rel="noopener" data-noi18n>
        {s.replace(/^https?:\/\//, "")}
      </a>
    );
  return s;
}
