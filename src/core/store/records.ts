"use client";
/**
 * Child tables attached to a record (the prototype's MR[recordId][tableKey]):
 * proposals of a request, products of a merchant, equipment of a factory, etc.
 * Rows are plain objects; the schema of each table lives with its module.
 *
 * ucode: each child table becomes its own table with a relation to the parent.
 */
import { create } from "zustand";
import seed from "@/data/seed/MR.json";

export type Row = Record<string, unknown>;

interface RecordTablesState {
  tables: Record<string, Record<string, Row[]>>;
  /** Seeds a table once (lazy init, like the prototype). */
  ensure: (recordId: string, table: string, init: () => Row[]) => void;
  set: (recordId: string, table: string, rows: Row[]) => void;
  add: (recordId: string, table: string, row: Row) => void;
  update: (recordId: string, table: string, index: number, patch: Row) => void;
  remove: (recordId: string, table: string, index: number) => void;
  removeRecord: (recordId: string) => void;
}

export const useRecordTables = create<RecordTablesState>()((set, get) => ({
  tables: seed as Record<string, Record<string, Row[]>>,
  ensure: (id, t, init) => {
    if (get().tables[id]?.[t]) return;
    set((s) => ({ tables: { ...s.tables, [id]: { ...(s.tables[id] || {}), [t]: init() } } }));
  },
  set: (id, t, rows) => set((s) => ({ tables: { ...s.tables, [id]: { ...(s.tables[id] || {}), [t]: rows } } })),
  add: (id, t, row) => {
    const rows = get().tables[id]?.[t] || [];
    get().set(id, t, [...rows, row]);
  },
  update: (id, t, i, patch) => {
    const rows = [...(get().tables[id]?.[t] || [])];
    rows[i] = { ...rows[i], ...patch };
    get().set(id, t, rows);
  },
  remove: (id, t, i) => {
    const rows = [...(get().tables[id]?.[t] || [])];
    rows.splice(i, 1);
    get().set(id, t, rows);
  },
  removeRecord: (id) =>
    set((s) => {
      const next = { ...s.tables };
      delete next[id];
      return { tables: next };
    }),
}));

const EMPTY: Row[] = [];
/** Reads one child table (empty array when missing). */
export const useChildRows = (recordId: string, table: string) =>
  useRecordTables((s) => s.tables[recordId]?.[table] ?? EMPTY);
