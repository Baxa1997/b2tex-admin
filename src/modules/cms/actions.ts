/**
 * Mutations of the admin content engine (the prototype's cmSave / cmDelOk /
 * cmst / mrSave / mrDelOk / newspub / tokadjok / gbrun). Every change goes
 * through the shared stores' actions and writes the audit log like the
 * prototype. UI feedback (toasts, navigation) stays in the components.
 */
import { useCms, CMS_MODELS, nextCmsId, type CmsItem, type CmsKey } from "@/core/store/cms";
import { useRecordTables, type Row } from "@/core/store/records";
import { addLog, ACTOR } from "@/core/store/log";
import type { CmsRelSchema } from "@/core/store/cms";
import { dt, fd } from "@/lib/format";
import { markDeleted, recordName, str, titleOf } from "./helpers";
import { initialChildRows } from "./init";

/** Author of record history lines (the prototype's "Aziza M."). */
const HIST_WHO = "Aziza M.";

type Hist = [string, string, string][];
const histOf = (x: CmsItem): Hist => x.hist || [];
const find = (key: CmsKey, id: string) => useCms.getState().items[key].find((x) => x.id === id);

/** Seeds the child tables of a record that has none yet (the prototype's cmRel). */
export function ensureChildTables(key: CmsKey, x: CmsItem) {
  const rt = useRecordTables.getState();
  const missing = Object.keys(CMS_MODELS[key].rel || {}).filter((t) => !rt.tables[x.id]?.[t]);
  if (!missing.length) return;
  const init = initialChildRows(key, x, useCms.getState().items);
  for (const [t, rows] of init) if (missing.includes(t)) rt.ensure(x.id, t, () => rows);
}

/**
 * Creates (id = "") or updates a record from form values. Core values go on
 * the item, custom field values into item.cf. Returns the saved record.
 */
export function saveCmsItem(key: CmsKey, id: string, core: Record<string, unknown>, cf: Record<string, unknown>): CmsItem {
  const M = CMS_MODELS[key];
  const s = useCms.getState();
  if (id) {
    const old = find(key, id);
    if (!old) throw new Error(`Unknown ${key} record ${id}`);
    // ucode: PUT /v2/items/{collection}/{id}
    s.patch(key, id, { ...core, cf: { ...(old.cf || {}), ...cf }, hist: [[fd(dt(0)), HIST_WHO, "Edited"], ...histOf(old)] });
    const x = find(key, id) as CmsItem;
    addLog(ACTOR.moderator, `Edited ${M.l.toLowerCase()} “${titleOf(key, x)}”`);
    return x;
  }
  const x: CmsItem = { id: nextCmsId(key), ...core, cf, hist: [] };
  if (M.dk && !x[M.dk]) x[M.dk] = dt(0);
  if (M.d0k && !x[M.d0k]) x[M.d0k] = dt(0);
  if (!x[M.sk]) x[M.sk] = M.st[0];
  // ucode: POST /v2/items/{collection}
  s.upsert(key, x);
  ensureChildTables(key, x);
  addLog(ACTOR.moderator, `Created ${M.l.toLowerCase()} “${titleOf(key, x)}”`);
  return x;
}

/** Status dropdown of a record card (the prototype's "cmst" change handler). */
export function setCmsStatus(key: CmsKey, id: string, value: string) {
  const M = CMS_MODELS[key];
  const x = find(key, id);
  if (!x) return;
  // ucode: PUT /v2/items/{collection}/{id} { status }
  useCms.getState().patch(key, id, { [M.sk]: value, hist: [[fd(dt(0)), HIST_WHO, "Status → " + value], ...histOf(x)] });
  addLog(ACTOR.moderator, `Set ${M.l.toLowerCase()} “${titleOf(key, x)}” to ${value}`);
}

/** Deletes a record and its child tables (the prototype's cmDelOk). */
export function deleteCmsItem(key: CmsKey, id: string) {
  const M = CMS_MODELS[key];
  const x = find(key, id);
  if (!x) return;
  markDeleted(id);
  // ucode: DELETE /v2/items/{collection}/{id} (child tables cascade)
  useCms.getState().remove(key, id);
  useRecordTables.getState().removeRecord(id);
  addLog(ACTOR.moderator, `Deleted ${M.l.toLowerCase()} “${titleOf(key, x)}”`);
}

/* ---------- child tables (the prototype's MR / mrSave / mrDelOk) ---------- */

/** Adds (index -1) or updates a child row; logs like the prototype. */
export function saveChildRow(recordId: string, table: string, schema: CmsRelSchema, index: number, row: Row) {
  const rt = useRecordTables.getState();
  // ucode: POST|PUT /v2/items/{child_table} (relation to the parent record)
  if (index > -1) rt.update(recordId, table, index, row);
  else rt.add(recordId, table, row);
  addLog(
    ACTOR.moderator,
    `${index > -1 ? "Edited" : "Added"} ${schema.l.toLowerCase()} “${str(row[schema.f[0][0]])}” for ${recordName(recordId)}`
  );
}

/** Removes a child row. */
export function deleteChildRow(recordId: string, table: string, index: number) {
  // ucode: DELETE /v2/items/{child_table}/{row_id}
  useRecordTables.getState().remove(recordId, table, index);
}
