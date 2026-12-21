"use client";
/**
 * What the Exhibitions screen of a manufacturer or a buyer remembers while the
 * session lasts: the filters, which panels are open and the calendar's month.
 * The exhibitions themselves, what the user saved and their company's stand
 * requests and registrations come from the server (GET /api/exhibitions).
 */
import { create } from "zustand";

export type EvFilterKey = "q" | "dir" | "city" | "m" | "y" | "saved" | "s";
/** Filters: q search, dir direction, city, m month index "0".."11", y year, saved "1", s sort. */
export type EvFilters = Partial<Record<EvFilterKey, string>>;

interface EventsState {
  f: EvFilters;
  filtersOpen: boolean;
  allDirs: boolean;
  /** The calendar's month as an offset from the month it opens on; 0 until the arrows are used. */
  calShift: number;
  setFilter: (k: EvFilterKey, v: string) => void;
  resetFilters: () => void;
  toggleFiltersOpen: () => void;
  toggleAllDirs: () => void;
  shiftCal: (d: number) => void;
}

export const useEvents = create<EventsState>()((set) => ({
  f: {},
  filtersOpen: true,
  allDirs: false,
  calShift: 0,
  setFilter: (k, v) => set((s) => ({ f: { ...s.f, [k]: v } })),
  resetFilters: () => set((s) => ({ f: { s: s.f.s } })),
  toggleFiltersOpen: () => set((s) => ({ filtersOpen: !s.filtersOpen })),
  toggleAllDirs: () => set((s) => ({ allDirs: !s.allDirs })),
  shiftCal: (d) => set((s) => ({ calShift: s.calShift + d })),
}));
