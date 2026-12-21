/**
 * The audit standard and companies' values against it.
 *
 * ucode tables: `audit_block` and `audit_indicator` hold the standard (edited
 * under Admin → Settings → Audit standard); `audit_value` holds one row per
 * company and indicator. The rating is counted from these by auditScores()
 * in @/data/audit.
 */
import "server-only";
import { createHash } from "node:crypto";
import { CHECK_METHODS, CONF_STATUSES, isApproved, ratingOf, type Audit, type AuditBlock, type AuditIndicator, type AuditValue, type ConfStatus } from "@/data/audit";
import type { Me } from "@/data/types";
import { fail, int, notFound, oneOf, text } from "./api";
import { addFile, dropEvidence } from "./files";
import { iso, type OrgRow } from "./orgs";
import { ucode } from "./ucode";

type BlockRow = { guid: string; name?: string | null; weight?: number | null; question?: string | null; evidence?: string | null; position?: number | null };
type IndicatorRow = {
  guid: string;
  audit_block_id?: string | null;
  name?: string | null;
  code?: string | null;
  method?: string | null;
  section?: string | null;
  evidence?: string | null;
  position?: number | null;
};
type ValueRow = {
  guid: string;
  organisation_id?: string | null;
  audit_indicator_id?: string | null;
  declared?: string | null;
  confirmed?: string | null;
  status?: string | null;
  factory_comment?: string | null;
  auditor_comment?: string | null;
  evidence_file_id?: string | null;
  declared_at?: string | null;
  checked_at?: string | null;
  checked_by_name?: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const byPosition = (a: { position?: number | null }, b: { position?: number | null }) => (a.position ?? 0) - (b.position ?? 0);

const toIndicator = (r: IndicatorRow): AuditIndicator => ({
  id: r.guid,
  blockId: r.audit_block_id ?? "",
  name: r.name ?? "",
  code: r.code ?? "",
  method: r.method ?? "",
  evidence: r.evidence ?? "",
  section: r.section ?? "",
});

/** The standard: blocks in order, each with its indicators in order. */
export async function getStandard(): Promise<AuditBlock[]> {
  const [blocks, indicators] = await Promise.all([ucode.list<BlockRow>("audit_block", {}, 200), ucode.list<IndicatorRow>("audit_indicator", {}, 500)]);
  return blocks.sort(byPosition).map((b) => ({
    id: b.guid,
    name: b.name ?? "",
    weight: typeof b.weight === "number" ? b.weight : null,
    question: b.question ?? "",
    evidence: b.evidence ?? "",
    indicators: indicators
      .filter((i) => i.audit_block_id === b.guid)
      .sort(byPosition)
      .map(toIndicator),
  }));
}

function toValue(r: ValueRow): AuditValue | null {
  const status = CONF_STATUSES.find((s) => s === r.status);
  if (!status) return null;
  return {
    declared: r.declared ?? "",
    confirmed: r.confirmed ?? "",
    status,
    factoryComment: r.factory_comment ?? "",
    auditorComment: r.auditor_comment ?? "",
    evidenceFileId: r.evidence_file_id ?? "",
    declaredAt: iso(r.declared_at),
    checkedAt: iso(r.checked_at),
    checkedBy: r.checked_by_name ?? "",
  };
}

const valueRows = (orgId: string) => ucode.list<ValueRow>("audit_value", { organisation_id: [orgId] }, 500);

function toAudit(blocks: AuditBlock[], rows: ValueRow[]): Audit {
  const known = new Set(blocks.flatMap((b) => b.indicators.map((i) => i.id)));
  const values: Audit["values"] = {};
  for (const r of rows) {
    const v = toValue(r);
    if (v && r.audit_indicator_id && known.has(r.audit_indicator_id)) values[r.audit_indicator_id] = v;
  }
  return { blocks, values };
}

/** The standard with one company's values. */
export async function getAudit(orgId: string): Promise<Audit> {
  const [blocks, rows] = await Promise.all([getStandard(), valueRows(orgId)]);
  return toAudit(blocks, rows);
}

/* ---------- the rating kept on the company ---------- */

/**
 * Lists show a company's trust rating without reading its audit values: the
 * rating is kept on the `organisation` row (`trust_rating`) with a key that
 * says which version of the standard it was counted with (`rating_key`).
 * It is counted again when one of the company's values changes, and for
 * every company when the standard changes.
 */

/** Changes whenever something the rating depends on changes: blocks, weights, or which indicators a block has. */
export const standardKey = (blocks: AuditBlock[]) =>
  createHash("sha256")
    .update(JSON.stringify(blocks.map((b) => [b.id, b.weight, b.indicators.map((i) => i.id)])))
    .digest("hex")
    .slice(0, 16);

/** Counts a company's rating and keeps it on its row. Returns the rating (null when nothing is filled in). */
export async function refreshRating(orgId: string, blocks?: AuditBlock[]): Promise<number | null> {
  const standard = blocks ?? (await getStandard());
  const rating = ratingOf(toAudit(standard, await valueRows(orgId)));
  await ucode.update("organisation", orgId, { trust_rating: rating, rating_key: standardKey(standard) });
  return rating;
}

/**
 * Counts again the ratings of the companies given that were counted with
 * another version of the standard, or never. Updates the rows passed in.
 */
export async function refreshStale(orgs: OrgRow[], blocks: AuditBlock[]): Promise<void> {
  const key = standardKey(blocks);
  const stale = orgs.filter((o) => o.rating_key !== key);
  // A few at a time: each is one read and one write in ucode.
  await Promise.all(
    Array.from({ length: Math.min(6, stale.length) }, async () => {
      for (let o = stale.shift(); o; o = stale.shift()) {
        o.trust_rating = await refreshRating(o.guid, blocks);
        o.rating_key = key;
      }
    })
  );
}

let ratingRun = 0;

/**
 * After the standard changed: counts every manufacturer's rating again.
 * A later call takes over from an earlier one that is still running. If this
 * is cut short (the server stops), refreshStale() finishes the job the next
 * time a list is shown.
 */
export async function refreshAllRatings(): Promise<void> {
  const run = ++ratingRun;
  const [blocks, orgs] = await Promise.all([getStandard(), ucode.listAll<OrgRow>("organisation", { kind: ["maker"] })]);
  const key = standardKey(blocks);
  for (const o of orgs) {
    if (run !== ratingRun) return;
    if (o.rating_key !== key) await refreshRating(o.guid, blocks);
  }
}

async function findIndicator(id: unknown): Promise<IndicatorRow> {
  if (typeof id !== "string" || !UUID.test(id)) throw fail("invalid_indicator");
  const row = (await ucode.list<IndicatorRow>("audit_indicator", { guid: [id] }, 1))[0];
  if (!row) throw fail("invalid_indicator");
  return row;
}

const valueRow = async (orgId: string, indicatorId: string) => (await ucode.list<ValueRow>("audit_value", { organisation_id: [orgId], audit_indicator_id: [indicatorId] }, 1))[0];

/**
 * A manufacturer declares its value for an indicator, with an optional note and
 * evidence file. The status becomes "Declared by factory" until an auditor
 * checks it. A value B2Tex has already confirmed cannot be changed this way.
 */
export async function declareValue(me: Me, input: { indicator: unknown; value: unknown; comment: unknown; file: File | null }): Promise<void> {
  if (!me.org || me.org.kind !== "maker") throw fail("forbidden", 403);
  const orgId = me.org.id;
  const indicator = await findIndicator(input.indicator);
  const declared = text(input.value, 200);
  if (!declared) throw fail("value_required");
  const current = await valueRow(orgId, indicator.guid);
  if (isApproved(CONF_STATUSES.find((s) => s === current?.status))) throw fail("already_confirmed", 409);

  const evidence = input.file ? await addFile(orgId, me, { kind: "evidence", title: indicator.name ?? "", ref: indicator.guid, file: input.file }) : null;
  const data = {
    declared,
    status: "declared",
    factory_comment: text(input.comment, 1000),
    declared_at: new Date().toISOString(),
    // Without a new file, the earlier evidence stays attached.
    ...(evidence ? { evidence_file_id: evidence.id } : {}),
  };
  try {
    if (current) await ucode.update("audit_value", current.guid, data);
    else await ucode.create("audit_value", { organisation_id: orgId, audit_indicator_id: indicator.guid, confirmed: "", auditor_comment: "", ...data });
  } catch (e) {
    // The value was not saved: do not keep a file that belongs to nothing.
    if (evidence) await dropEvidence(evidence.id, true).catch(() => undefined);
    throw e;
  }
  await refreshRating(orgId);
  // A new file takes the place of the one sent before.
  const replaced = evidence ? (current?.evidence_file_id ?? "") : "";
  if (replaced) await dropEvidence(replaced).catch((e) => console.error("[audit] could not remove replaced evidence:", e instanceof Error ? e.message : e));
}

/** An auditor records what was confirmed for an indicator and its confirmation status. */
export async function checkValue(orgId: string, me: Me, input: Record<string, unknown>): Promise<void> {
  const indicator = await findIndicator(input.indicator);
  const status = oneOf(input.status, CONF_STATUSES) as ConfStatus | null;
  if (!status) throw fail("invalid_status");
  const current = await valueRow(orgId, indicator.guid);
  const data = {
    declared: text(input.declared, 200),
    confirmed: text(input.confirmed, 200),
    status,
    auditor_comment: text(input.comment, 1000),
    checked_at: new Date().toISOString(),
    checked_by_name: me.user.name || me.user.email,
  };
  if (current) await ucode.update("audit_value", current.guid, data);
  else await ucode.create("audit_value", { organisation_id: orgId, audit_indicator_id: indicator.guid, factory_comment: "", ...data });
  await refreshRating(orgId);
}

/* ---------- editing the standard ---------- */

/**
 * Creates or changes a block or an indicator.
 *   { type: "Block", id?, name, weight?, question?, evidence? }
 *   { type: "Indicator", id?, block (for a new one), name, code?, method?, section?, evidence? }
 */
export async function saveStandardNode(input: Record<string, unknown>): Promise<void> {
  const type = oneOf(input.type, ["Block", "Indicator"] as const);
  if (!type) throw fail("invalid_type");
  const name = text(input.name, 200);
  if (!name) throw fail("name_required");
  const id = typeof input.id === "string" && UUID.test(input.id) ? input.id : "";
  const evidence = text(input.evidence, 600);

  if (type === "Block") {
    const weight = input.weight === "" || input.weight == null ? null : int(input.weight, 0, 100);
    if (input.weight !== "" && input.weight != null && weight === null) throw fail("invalid_weight");
    const data = { name, weight, question: text(input.question, 300), evidence };
    if (id) {
      if (!(await ucode.list("audit_block", { guid: [id] }, 1)).length) throw notFound();
      await ucode.update("audit_block", id, data);
    } else {
      const last = Math.max(0, ...(await ucode.list<BlockRow>("audit_block", {}, 200)).map((b) => b.position ?? 0));
      await ucode.create("audit_block", { ...data, position: last + 1 });
    }
    return;
  }

  const method = input.method === "" || input.method == null ? "" : oneOf(input.method, CHECK_METHODS);
  if (method === null) throw fail("invalid_method");
  const data = { name, code: text(input.code, 40), method, section: text(input.section, 20), evidence };
  if (id) {
    if (!(await ucode.list("audit_indicator", { guid: [id] }, 1)).length) throw notFound();
    await ucode.update("audit_indicator", id, data);
  } else {
    const block = typeof input.block === "string" && UUID.test(input.block) ? input.block : "";
    if (!block || !(await ucode.list("audit_block", { guid: [block] }, 1)).length) throw fail("invalid_block");
    const last = Math.max(0, ...(await ucode.list<IndicatorRow>("audit_indicator", { audit_block_id: [block] }, 500)).map((i) => i.position ?? 0));
    await ucode.create("audit_indicator", { ...data, audit_block_id: block, position: last + 1 });
  }
}

/** Deletes an indicator with every company's value for it, or a block with all its indicators. */
export async function deleteStandardNode(idInput: unknown): Promise<void> {
  const id = typeof idInput === "string" && UUID.test(idInput) ? idInput : "";
  if (!id) throw notFound();
  const dropIndicator = async (indicatorId: string) => {
    // Values first: ucode would otherwise keep them, pointing at nothing.
    for (;;) {
      const values = await ucode.list("audit_value", { audit_indicator_id: [indicatorId] }, 200);
      if (!values.length) break;
      await Promise.all(values.map((v) => ucode.remove("audit_value", v.guid)));
    }
    await ucode.remove("audit_indicator", indicatorId);
  };
  if ((await ucode.list("audit_indicator", { guid: [id] }, 1)).length) return dropIndicator(id);
  if (!(await ucode.list("audit_block", { guid: [id] }, 1)).length) throw notFound();
  for (const i of await ucode.list("audit_indicator", { audit_block_id: [id] }, 500)) await dropIndicator(i.guid);
  await ucode.remove("audit_block", id);
}
