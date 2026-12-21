/**
 * The B2Tex audit standard and a company's values against it. Shared by the
 * server and the screens, so the rating is counted the same way everywhere.
 *
 * The standard is a list of blocks (Production, Quality, ...) with indicators.
 * For each indicator a company has what it declared, what the auditor
 * confirmed and a confirmation status; the rating is built from the statuses.
 */
import type { Tone } from "./types";

/** Confirmation statuses, from best to worst. */
export const CONF_STATUSES = ["documented", "audit", "declared", "not_confirmed"] as const;
export type ConfStatus = (typeof CONF_STATUSES)[number];

/** Label, colour and points (out of 100) of each confirmation status. */
export const CONF: Record<ConfStatus, { label: string; tone: Tone; points: number }> = {
  documented: { label: "Documented", tone: "ok", points: 100 },
  audit: { label: "Confirmed by audit", tone: "wa", points: 85 },
  declared: { label: "Declared by factory", tone: "nt", points: 50 },
  not_confirmed: { label: "Not confirmed", tone: "no", points: 0 },
};

/** Statuses that count as checked and accepted by B2Tex. */
export const isApproved = (s: ConfStatus | undefined) => s === "documented" || s === "audit";

export const CHECK_METHODS = ["Documents", "Field audit", "Documents + field audit", "Documents + registry"] as const;

export interface AuditIndicator {
  id: string;
  blockId: string;
  name: string;
  code: string;
  method: string;
  /** What the auditor collects, or the formula. */
  evidence: string;
  /** Section of the written standard, e.g. "4.1". */
  section: string;
}

export interface AuditBlock {
  id: string;
  name: string;
  /** Share of the block in the overall rating, %. */
  weight: number | null;
  /** The buyer's question the block answers. */
  question: string;
  evidence: string;
  indicators: AuditIndicator[];
}

export interface AuditValue {
  declared: string;
  confirmed: string;
  status: ConfStatus;
  /** The factory's note for the auditor. */
  factoryComment: string;
  /** The auditor's note for the factory. */
  auditorComment: string;
  /** Id of the evidence file ("" when none). */
  evidenceFileId: string;
  declaredAt: string;
  checkedAt: string;
  checkedBy: string;
}

export interface Audit {
  blocks: AuditBlock[];
  /** By indicator id. An indicator without an entry has not been filled in. */
  values: Record<string, AuditValue>;
}

export interface AuditScores {
  /** Overall rating, 0-100. */
  total: number;
  /** By block id: rating 0-100 and the worst status among its filled-in indicators. */
  blocks: Record<string, { score: number; worst: ConfStatus | null }>;
  counts: { total: number; approved: number; waiting: number; returned: number; empty: number };
}

/**
 * The rating. An indicator scores the points of its status, 0 when not filled
 * in. A block's rating is the average of its indicators. The overall rating is
 * the average of the blocks weighted by their weights; when no weights are set,
 * all indicators count the same.
 */
export function auditScores(a: Audit): AuditScores {
  const counts = { total: 0, approved: 0, waiting: 0, returned: 0, empty: 0 };
  const blocks: AuditScores["blocks"] = {};
  let weighted = 0;
  let weights = 0;
  let sum = 0;
  for (const b of a.blocks) {
    let points = 0;
    let worst: ConfStatus | null = null;
    for (const ind of b.indicators) {
      const st = a.values[ind.id]?.status;
      counts.total++;
      if (!st) counts.empty++;
      else if (isApproved(st)) counts.approved++;
      else if (st === "declared") counts.waiting++;
      else counts.returned++;
      points += st ? CONF[st].points : 0;
      if (st && (!worst || CONF_STATUSES.indexOf(st) > CONF_STATUSES.indexOf(worst))) worst = st;
    }
    const score = b.indicators.length ? Math.round(points / b.indicators.length) : 0;
    blocks[b.id] = { score, worst };
    sum += points;
    if (b.indicators.length && b.weight && b.weight > 0) {
      weighted += score * b.weight;
      weights += b.weight;
    }
  }
  const total = weights > 0 ? Math.round(weighted / weights) : counts.total ? Math.round(sum / counts.total) : 0;
  return { total, blocks, counts };
}

/** The overall rating, or null when the company has filled in nothing yet. */
export function ratingOf(a: Audit): number | null {
  const s = auditScores(a);
  return s.counts.total && s.counts.empty < s.counts.total ? s.total : null;
}

/** Stage of the audit at which an indicator was checked, from its status: [stage, state]. */
export const checkStage = (s: ConfStatus | undefined): [string, string] =>
  s === "documented"
    ? ["Document check", "Approved"]
    : s === "audit"
      ? ["Site visit", "Approved"]
      : s === "declared"
        ? ["Scoring", "Waiting for check"]
        : s === "not_confirmed"
          ? ["Site visit", "Returned to you"]
          : ["—", "Not filled in"];
