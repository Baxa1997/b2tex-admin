"use client";
/**
 * Regions, cities and districts for the map, read from Settings → Directories
 * → Regions (the prototype's REGT: uzRegs / regNode / kidsOf / regPlaces).
 * Edits made by the admin there show up on the map.
 */
import { useMemo } from "react";
import { useSettingsRows } from "@/core/store/settings";
import { REG } from "@/data/reference";
import type { RegionKey } from "@/data/types";

/** A row of the regions tree (Country → Region → City → District). */
export interface RegionNode {
  id: string;
  p: string | null;
  n: string;
  type: string;
  code?: string;
  /** Map key of a region outline (fergana, tashkent, …). */
  key?: string;
}

export interface Place {
  n: string;
  t: "City" | "District";
  /** Parent city of a district. */
  city?: string;
}

export interface RegionTree {
  /** Regions of Uzbekistan. */
  regs: RegionNode[];
  node: (key: string) => RegionNode | undefined;
  /** Cities of a region, each followed by its districts. */
  places: (key: string) => Place[];
  /** Region display name. */
  name: (key: string) => string;
}

export function regionTree(rows: RegionNode[]): RegionTree {
  const uz = rows.find((n) => !n.p && n.code === "UZ") || rows.find((n) => !n.p);
  const regs = uz ? rows.filter((n) => n.p === uz.id) : [];
  const kids = (id: string) => rows.filter((n) => n.p === id);
  const node = (k: string) => regs.find((n) => n.key === k);
  const cache = new Map<string, Place[]>();
  const places = (k: string) => {
    const hit = cache.get(k);
    if (hit) return hit;
    const out: Place[] = [];
    const r = node(k);
    if (r)
      for (const c of kids(r.id)) {
        out.push({ n: c.n, t: "City" });
        for (const d of kids(c.id)) out.push({ n: d.n, t: "District", city: c.n });
      }
    cache.set(k, out);
    return out;
  };
  const name = (k: string) => node(k)?.n ?? REG[k as RegionKey]?.[0] ?? k;
  return { regs, node, places, name };
}

export function useRegionTree() {
  const rows = useSettingsRows("regions");
  return useMemo(() => regionTree(rows as unknown as RegionNode[]), [rows]);
}
