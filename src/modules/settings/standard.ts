"use client";
/**
 * Settings → Audit standard is the one settings table kept in the backend: the
 * ucode tables `audit_block` and `audit_indicator`, through /api/admin/standard.
 * Its rows are loaded into the settings store in the shape the tree table
 * expects (blocks at the top level, indicators under them), and every change
 * goes to the server first.
 */
import type { AuditBlock } from "@/data/audit";
import { api, messageOf } from "@/core/api";
import { useSettings, type SettingsRow } from "@/core/store/settings";
import { toast } from "@/core/store/ui";

/** The settings table that holds the audit standard. */
export const STANDARD = "astd";

const toRows = (blocks: AuditBlock[]): SettingsRow[] =>
  blocks.flatMap((b) => [
    { id: b.id, p: null as unknown as string, n: b.name, type: "Block", w: b.weight ?? "", ev: b.evidence, q: b.question },
    ...b.indicators.map((i) => ({ id: i.id, p: b.id, n: i.name, type: "Indicator", code: i.code, method: i.method, ev: i.evidence, sec: i.section })),
  ]);

const show = (blocks: AuditBlock[]) => useSettings.getState().setRows(STANDARD, toRows(blocks));

/** Loads the standard into the settings store. Resolves to "" or the error text. */
export async function loadStandard(): Promise<string> {
  try {
    show((await api<{ blocks: AuditBlock[] }>("/api/admin/standard")).blocks);
    return "";
  } catch (e) {
    return messageOf(e);
  }
}

async function change(body: Record<string, unknown>): Promise<boolean> {
  try {
    show((await api<{ blocks: AuditBlock[] }>("/api/admin/standard", { body })).blocks);
    return true;
  } catch (e) {
    toast(messageOf(e));
    return false;
  }
}

/** Creates or changes a block or an indicator. `o` holds the form values by the table's field keys. */
export const saveStandardNode = (node: { id?: string; p: string | null; type: string }, o: Record<string, string | number>) =>
  change({ action: "save", type: node.type, id: node.id, block: node.p, name: o.n, weight: o.w, question: o.q, code: o.code, method: o.method, section: o.sec, evidence: o.ev });

/** Deletes an indicator with every company's value for it, or a block with its indicators. */
export const deleteStandardNode = (id: string) => change({ action: "delete", id });
