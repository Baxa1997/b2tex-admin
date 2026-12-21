"use client";
/**
 * Map state (the prototype's MS): drill-down level, focused region / city,
 * filters, panel visibility and the selected factory. Module-level, so the map
 * keeps its place and filters when the user comes back to it. The view box
 * itself lives in the map component (it changes on every animation frame).
 */
import { create } from "zustand";
import type { Tier } from "@/data/types";
import type { MapFactory } from "./data";

export interface MapFilters {
  /** Company name search */
  q: string;
  /** Direction */
  dir: string;
  /** Region filter (region key) */
  freg: string;
  /** City / district filter */
  fcity: string;
  tiers: Record<Tier, boolean>;
}

export interface MapView extends MapFilters {
  /** 1 = regions, 2 = cities, districts and factories of `reg` */
  lvl: 1 | 2;
  reg: string;
  city: string;
  /** Filter panel open */
  open: boolean;
  /** Selected factory id */
  sel: string;
  /** Window width at the last visit (the panel closes when the map opens on a narrow screen). */
  lastW: number;
}

interface MapState extends MapView {
  patch: (p: Partial<MapView>) => void;
  toggleTier: (t: Tier) => void;
  resetFilters: () => void;
}

const ALL_TIERS: Record<Tier, boolean> = { gr: true, tq: true, em: true };

export const useMapStore = create<MapState>()((set) => ({
  lvl: 1,
  reg: "",
  city: "",
  q: "",
  dir: "",
  freg: "",
  fcity: "",
  tiers: ALL_TIERS,
  open: typeof window === "undefined" || window.innerWidth > 900,
  sel: "",
  lastW: 0,
  patch: (p) => set(p),
  toggleTier: (t) => set((s) => ({ tiers: { ...s.tiers, [t]: !s.tiers[t] } })),
  resetFilters: () => set({ q: "", dir: "", freg: "", fcity: "", tiers: ALL_TIERS, sel: "" }),
}));

/**
 * Factories matching the filters (the prototype's mfOk). The name search runs on
 * the name shown: the server does not send a buyer the names that are hidden,
 * so a hidden factory cannot be found by its name.
 */
export function filterFactories(list: MapFactory[], s: MapFilters) {
  const q = s.q.trim().toLowerCase();
  return list.filter(
    (f) =>
      (!q || f.name.toLowerCase().includes(q)) &&
      (!s.dir || f.dir === s.dir) &&
      (!s.freg || f.reg === s.freg) &&
      (!s.fcity || f.dist === s.fcity) &&
      s.tiers[f.tier]
  );
}
