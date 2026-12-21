"use client";
/**
 * Per-table behaviour of the settings tables that the prototype kept as
 * functions inside SET (not exportable to SET.json): select options computed
 * from other tables, tree table columns and the flat table cell renderer.
 */
import type { ReactNode } from "react";
import type { SettingsRow, SettingsTable } from "@/core/store/settings";
import { Pill } from "@/ui";
import { fmt } from "@/lib/format";
import type { FormField, SetField, TreeCol, TreeNode } from "./types";

export type Tables = Record<string, SettingsTable>;

/** Parties of an order (stages: Responsible / Approver, documents: Uploaded by). */
export const PARTY = ["Buyer", "Seller", "Moderator"];

/** Fields of a table with the tree "levels" element typed. */
export const fieldsOf = (M: SettingsTable) => (M.f || []) as unknown as SetField[];

/** Tree nodes of a tree table. */
export const nodesOf = (M: SettingsTable) => (M.r || []) as unknown as TreeNode[];

const parentRows = (t: Tables, table: string, nested: boolean) =>
  (t[table]?.r || []).filter((n) => (nested ? !!n.p : !n.p)).map((n) => String(n.n ?? ""));

/** Options the prototype computed from other tables at render time. */
const OPTIONS: Record<string, Record<string, (t: Tables) => string[]>> = {
  stages: { resp: () => PARTY, appr: () => PARTY },
  tdocs: {
    stage: (t) => parentRows(t, "stages", false),
    status: (t) => ["Any status", ...parentRows(t, "stages", true)],
    who: () => PARTY,
  },
  users: { role: (t) => (t.roles?.r || []).map((r) => String(r.n ?? "")) },
};

/** Select options of a field (the prototype's fopts). */
export const optionsOf = (table: string, f: SetField, t: Tables): string[] => OPTIONS[table]?.[f[0]]?.(t) ?? f[3] ?? [];

/** Form fields of a table (the prototype's crudForm input); `firstRequired` marks the first field required. */
export const formFields = (table: string, F: SetField[], t: Tables, firstRequired: boolean): FormField[] =>
  F.map((f, j) => ({ k: f[0], n: f[1], t: f[2] || "text", o: optionsOf(table, f, t), req: firstRequired && j === 0 }));

/** Columns of the tree tables (the prototype's tcols). */
export const TREE_COLS: Record<string, TreeCol[]> = {
  regions: [
    ["Code", (n) => <span data-noi18n>{String(n.code ?? "")}</span>],
    ["Factories", (n) => (n.fac != null ? fmt(n.fac as number) : "")],
  ],
  industries: [["Code", (n) => <span data-noi18n>{String(n.code ?? "")}</span>]],
  astd: [
    ["Method / weight", (n) => (n.type === "Block" ? (n.w ? `${n.w}%` : "") : String(n.method ?? ""))],
    ["Evidence", (n) => <span className="sm mut">{String(n.ev ?? "")}</span>],
  ],
  stages: PARTY.map(
    (r): TreeCol => [
      r,
      (n) =>
        n.type === "Status" ? (
          <span className="rcell">
            {n.resp === r ? (
              <span className="raci rR" title="Responsible">
                R
              </span>
            ) : null}
            {n.appr === r ? (
              <span className="raci rA" title="Approver">
                A
              </span>
            ) : null}
          </span>
        ) : (
          ""
        ),
      true,
    ]
  ),
};

/** Columns whose values are names, emails, codes or file names (never translated). */
const NO_I18N = new Set(["e", "code", "file"]);
const NO_I18N_TABLE: Record<string, string[]> = { users: ["n"] };

/** Cell of a flat settings table (the prototype's `cell`). */
export function cellOf(table: string, F: SetField[], f: SetField, r: SettingsRow): ReactNode {
  const k = f[0];
  const v = r[k];
  const s = String(v ?? "");
  if (k === "st" || k === "on" || k === "req" || k === "tbl" || k === "final")
    return (
      <Pill tone={/Active|Connected|Yes|Imported/.test(s) ? "ok" : /Error|Blocked|Failed/.test(s) ? "no" : /Partially/.test(s) ? "wa" : "nt"}>{s}</Pill>
    );
  if (k === "kind") return <Pill tone={/Earn/.test(s) ? "ok" : "wa"}>{s}</Pill>;
  if (k === "c" && F.some((x) => x[0] === "c" && x[1] === "Colour"))
    return (
      <>
        <span className={`cdot c-${s.toLowerCase()}`}></span>
        {s}
      </>
    );
  if (NO_I18N.has(k) || NO_I18N_TABLE[table]?.includes(k)) return <span data-noi18n>{s}</span>;
  return s;
}
