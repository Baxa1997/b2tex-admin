"use client";
/**
 * UI state shared by the shell and every module: modal, toast, tabs,
 * list view preferences, global search and the onboarding tour.
 */
import type { ReactNode } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ListMode = "table" | "board" | "timeline" | "calendar";

interface UiState {
  modal: { node: ReactNode; wide: boolean; className?: string } | null;
  toastMsg: { text: string; id: number } | null;
  tabs: Record<string, string>;
  globalQuery: string;
  navOpen: boolean;
  tour: number; // -1 = off, otherwise current step
  openModal: (node: ReactNode, opts?: ModalOptions) => void;
  closeModal: () => void;
  showToast: (text: string) => void;
  setTab: (key: string, value: string) => void;
  setGlobalQuery: (q: string) => void;
  setNavOpen: (open: boolean) => void;
  setTour: (step: number) => void;
}

export const useUi = create<UiState>()((set) => ({
  modal: null,
  toastMsg: null,
  tabs: {},
  globalQuery: "",
  navOpen: false,
  tour: -1,
  openModal: (node, opts) => set({ modal: { node, wide: !!opts?.wide, className: opts?.className } }),
  closeModal: () => set({ modal: null }),
  showToast: (text) => set({ toastMsg: { text, id: Date.now() } }),
  setTab: (key, value) => set((s) => ({ tabs: { ...s.tabs, [key]: value } })),
  setGlobalQuery: (q) => set({ globalQuery: q }),
  setNavOpen: (open) => set({ navOpen: open }),
  setTour: (step) => set({ tour: step }),
}));

/** Dialog options: `wide` for the wide layout, `className` for an extra class on the dialog box (e.g. "ppm"). */
export interface ModalOptions {
  wide?: boolean;
  className?: string;
}

/** Opens a modal. Pass a <ModalFrame> (or any element) as the content. */
export const openModal = (node: ReactNode, opts?: ModalOptions) => useUi.getState().openModal(node, opts);
export const closeModal = () => useUi.getState().closeModal();
/** Shows a short status message at the bottom of the screen. */
export const toast = (text: string) => useUi.getState().showToast(text);

/**
 * Tab state that survives navigation inside the session (like the prototype's S.tab).
 * Returns [current, set]. `allowed` limits the value to known tab ids.
 */
export function useTab(key: string, fallback: string, allowed?: string[]): [string, (v: string) => void] {
  const v = useUi((s) => s.tabs[key]);
  const setTab = useUi((s) => s.setTab);
  const cur = v && (!allowed || allowed.includes(v)) ? v : fallback;
  return [cur, (nv: string) => setTab(key, nv)];
}

interface ListPrefs {
  mode: Record<string, ListMode>;
  query: Record<string, string>;
  filter: Record<string, Record<string, string>>;
  sort: Record<string, string>;
  filterOpen: Record<string, boolean>;
  cal: Record<string, number>;
  setMode: (k: string, m: ListMode) => void;
  setQuery: (k: string, q: string) => void;
  setFilter: (k: string, f: string, v: string) => void;
  resetFilters: (k: string) => void;
  setSort: (k: string, v: string) => void;
  toggleFilterRow: (k: string) => void;
  setCal: (k: string, off: number) => void;
}

/** Per-list preferences. Only the view mode is persisted, like the prototype. */
export const useListPrefs = create<ListPrefs>()(
  persist(
    (set) => ({
      mode: {},
      query: {},
      filter: {},
      sort: {},
      filterOpen: {},
      cal: {},
      setMode: (k, m) => set((s) => ({ mode: { ...s.mode, [k]: m } })),
      setQuery: (k, q) => set((s) => ({ query: { ...s.query, [k]: q } })),
      setFilter: (k, f, v) => set((s) => ({ filter: { ...s.filter, [k]: { ...(s.filter[k] || {}), [f]: v } } })),
      resetFilters: (k) => set((s) => ({ filter: { ...s.filter, [k]: {} }, sort: { ...s.sort, [k]: "" } })),
      setSort: (k, v) => set((s) => ({ sort: { ...s.sort, [k]: v } })),
      toggleFilterRow: (k) => set((s) => ({ filterOpen: { ...s.filterOpen, [k]: s.filterOpen[k] === false } })),
      setCal: (k, off) => set((s) => ({ cal: { ...s.cal, [k]: off } })),
    }),
    { name: "b2p-lists", partialize: (s) => ({ mode: s.mode }) as Partial<ListPrefs> }
  )
);
