"use client";
import { useMemo } from "react";
import { useCms } from "@/core/store/cms";
import { useRecordTables, type Row } from "@/core/store/records";
import type { CmsCtx } from "./types";

const NO_ROWS: Row[] = [];

/** Live data for the model extras: every collection and every child table. */
export function useCmsCtx(): CmsCtx {
  const items = useCms((s) => s.items);
  const tables = useRecordTables((s) => s.tables);
  return useMemo(() => ({ items, rows: (id: string, t: string) => tables[id]?.[t] ?? NO_ROWS }), [items, tables]);
}
