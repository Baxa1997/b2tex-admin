"use client";
/**
 * Admin settings tables (the prototype's SET): header tickers, regions,
 * industries, audit standard, confirmation statuses, order stages, required
 * documents, request statuses, Gold Base imports, token rules, staff users,
 * roles, system documents, integrations, tender TZ templates.
 *
 * Flat tables have rows `r`; tree tables have `tree: 1` and rows with `id`/`p`
 * (parent id). Other modules read from here (ticker, audit standard, stages).
 */
import { create } from "zustand";
import SET_SEED from "@/data/seed/SET.json";

export type SettingsRow = Record<string, unknown> & { id?: string; p?: string };

export interface SettingsTable {
  g: string; // group label in the settings menu
  l: string; // table label
  f: [string, string, string?, string[]?][]; // fields: key, label, type, options
  r: SettingsRow[];
  tree?: number;
  levels?: string[];
  note?: string;
  tcols?: unknown;
  wide?: number;
  ro?: number;
}

interface SettingsState {
  tables: Record<string, SettingsTable>;
  setRows: (table: string, rows: SettingsRow[]) => void;
}

export const useSettings = create<SettingsState>()((set) => ({
  tables: SET_SEED as unknown as Record<string, SettingsTable>,
  setRows: (table, rows) => set((s) => ({ tables: { ...s.tables, [table]: { ...s.tables[table], r: rows } } })),
}));

const EMPTY: SettingsRow[] = [];
/** Rows of one settings table. */
export const useSettingsRows = (table: string) => useSettings((s) => s.tables[table]?.r ?? EMPTY);
