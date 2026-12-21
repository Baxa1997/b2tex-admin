/**
 * Verification requests: a manufacturer applies for the verified (turquoise) or
 * audited (emerald) passport, a moderator logs phone checks and decides. An
 * approval changes the organisation's passport status, which opens the closed
 * sections of the manufacturer panel.
 */
import "server-only";
import { CALL_RESULTS, STAGES, type Stage, type VerificationCall, type VerificationEvent, type VerificationRequest } from "@/data/backend";
import type { Me } from "@/data/types";
import { fail, int, notFound, oneOf, text } from "./api";
import { iso, toCompany, type OrgRow } from "./orgs";
import { ucode } from "./ucode";

type RequestRow = {
  guid: string;
  code?: string | null;
  ask?: string | null;
  address?: string | null;
  sewing_lines?: number | null;
  note?: string | null;
  status?: string | null;
  decision?: string | null;
  decision_comment?: string | null;
  decided_at?: string | null;
  submitted_by_name?: string | null;
  decided_by_name?: string | null;
  organisation_id?: string | null;
  organisation_id_data?: OrgRow | null;
  stage?: string | null;
  created_at?: string | null;
};

type EventRow = { guid: string; stage?: string | null; note?: string | null; actor_name?: string | null; at?: string | null; created_at?: string | null };

type CallRow = { guid: string; result?: string | null; note?: string | null; moderator_name?: string | null; created_at?: string | null };

const OPEN = ["new", "called"];
const STATUSES = ["new", "called", "approved", "rejected"] as const;
const DECISIONS = ["verified", "audited", "rejected"] as const;

function toRequest(r: RequestRow): VerificationRequest {
  return {
    id: r.guid,
    code: r.code ?? "",
    ask: r.ask === "audit" ? "audit" : "verification",
    address: r.address ?? "",
    sewingLines: typeof r.sewing_lines === "number" ? r.sewing_lines : null,
    note: r.note ?? "",
    status: STATUSES.find((s) => s === r.status) ?? "new",
    decision: DECISIONS.find((d) => d === r.decision) ?? "",
    decisionComment: r.decision_comment ?? "",
    decidedAt: iso(r.decided_at),
    decidedBy: r.decided_by_name ?? "",
    submittedBy: r.submitted_by_name ?? "",
    createdAt: iso(r.created_at),
    company: toCompany(r.organisation_id_data ?? { guid: r.organisation_id ?? "" }),
    // A decided request is at its last step, whatever was recorded on the way.
    stage: r.status === "approved" || r.status === "rejected" ? "decision" : (STAGES.find((x) => x === r.stage) ?? "sent"),
  };
}

const actor = (me: Me) => me.user.name || me.user.email;

/** Adds a line to a request's history. */
const addEvent = (requestId: string, stage: Stage, by: string, note = "") =>
  ucode.create("verification_event", { verification_request_id: requestId, stage, note, actor_name: by, at: new Date().toISOString() });

const newestFirst = (a: { createdAt: string }, b: { createdAt: string }) => b.createdAt.localeCompare(a.createdAt);

/** Requests waiting for a decision, newest first. */
export async function listOpenRequests(): Promise<VerificationRequest[]> {
  // ucode cannot sort by creation time, so it is done here.
  return (await ucode.list<RequestRow>("verification_request", { status: OPEN }, 500)).map(toRequest).sort(newestFirst);
}

/** Every request of one organisation, newest first. */
export async function requestsOfOrg(orgId: string): Promise<VerificationRequest[]> {
  return (await ucode.list<RequestRow>("verification_request", { organisation_id: [orgId] }, 200)).map(toRequest).sort(newestFirst);
}

async function findRow(code: string): Promise<RequestRow> {
  const row = (await ucode.list<RequestRow>("verification_request", { code: [code] }, 1))[0];
  if (!row) throw notFound();
  return row;
}

/** Phone checks and history of a request row. */
async function withLog(row: RequestRow): Promise<VerificationRequest> {
  const [callRows, eventRows] = await Promise.all([
    ucode.list<CallRow>("verification_call", { verification_request_id: [row.guid] }, 200),
    ucode.list<EventRow>("verification_event", { verification_request_id: [row.guid] }, 200),
  ]);
  const calls: VerificationCall[] = callRows
    .map((c) => ({ id: c.guid, at: iso(c.created_at), moderator: c.moderator_name ?? "", result: c.result ?? "", note: c.note ?? "" }))
    .sort((a, b) => b.at.localeCompare(a.at));
  const events: VerificationEvent[] = eventRows
    .map((e) => ({ id: e.guid, stage: STAGES.find((x) => x === e.stage) ?? "sent", note: e.note ?? "", actor: e.actor_name ?? "", at: iso(e.at ?? e.created_at) }))
    .sort((a, b) => a.at.localeCompare(b.at));
  const request = toRequest(row);
  // Requests made before the history existed still start with "sent".
  if (!events.some((e) => e.stage === "sent")) events.unshift({ id: "sent", stage: "sent", note: "", actor: request.submittedBy, at: request.createdAt });
  return { ...request, calls, events };
}

/** One request by its code (VR-0001), with its phone check log and history. */
export async function getRequest(code: string): Promise<VerificationRequest> {
  return withLog(await findRow(code));
}

/**
 * What a manufacturer sees of its own request: the open one, or the last
 * decided one, with its history. The moderator's phone log is not included.
 */
export async function requestOfOrg(orgId: string): Promise<VerificationRequest | null> {
  const rows = await ucode.list<RequestRow>("verification_request", { organisation_id: [orgId] }, 200);
  const sorted = rows.sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  const row = sorted.find((r) => OPEN.includes(r.status ?? "")) ?? sorted[0];
  if (!row) return null;
  const request = await withLog(row);
  delete request.calls;
  return request;
}

/** What a manufacturer may apply for: nothing while a request is open or once audited. */
export function canApplyFor(makerStatus: string, hasOpenRequest: boolean): ("verification" | "audit")[] {
  if (hasOpenRequest || makerStatus === "audited") return [];
  return makerStatus === "verified" ? ["audit"] : ["verification", "audit"];
}

/** A manufacturer applies. One open request per company. */
export async function applyForVerification(me: Me, input: Record<string, unknown>): Promise<VerificationRequest> {
  if (!me.org || me.org.kind !== "maker") throw fail("forbidden", 403);
  const mine = await requestsOfOrg(me.org.id);
  const allowed = canApplyFor(me.org.makerStatus ?? "basic", mine.some((r) => OPEN.includes(r.status)));
  if (!allowed.length) throw fail(mine.some((r) => OPEN.includes(r.status)) ? "request_open" : "nothing_to_apply_for", 409);

  const ask = oneOf(input.ask, allowed);
  if (!ask) throw fail("invalid_ask");
  const address = text(input.address, 200);
  if (!address) throw fail("address_required");
  const lines = input.sewingLines === "" || input.sewingLines == null ? null : int(input.sewingLines, 0, 10_000);
  if (input.sewingLines !== "" && input.sewingLines != null && lines === null) throw fail("invalid_lines");

  const row = await ucode.create<RequestRow>("verification_request", {
    organisation_id: me.org.id,
    ask,
    address,
    sewing_lines: lines,
    note: text(input.note, 1000),
    status: "new",
    stage: "sent",
    submitted_by_id: me.user.id,
    submitted_by_name: actor(me),
  });
  await addEvent(row.guid, "sent", actor(me));
  // The created row comes back without its code and company; read it again.
  return toRequest((await ucode.list<RequestRow>("verification_request", { guid: [row.guid] }, 1))[0] ?? row);
}

/**
 * A moderator moves a request to a stage (document check, site visit, scoring)
 * with an optional note. The factory sees the stage, who set it and the note.
 */
export async function setStage(code: string, me: Me, input: Record<string, unknown>): Promise<VerificationRequest> {
  const row = await findRow(code);
  if (!OPEN.includes(row.status ?? "")) throw fail("request_closed", 409);
  // The first and the last stage are set by applying and by deciding.
  const stage = oneOf(input.stage, ["documents", "visit", "scoring"] as const);
  if (!stage) throw fail("invalid_stage");
  await ucode.update("verification_request", row.guid, { stage });
  await addEvent(row.guid, stage, actor(me), text(input.note, 500));
  return getRequest(code);
}

/** A moderator logs a phone call. A call that reached the factory marks the phone check as done. */
export async function logCall(code: string, me: Me, input: Record<string, unknown>): Promise<VerificationRequest> {
  const row = await findRow(code);
  if (!OPEN.includes(row.status ?? "")) throw fail("request_closed", 409);
  const result = oneOf(input.result, CALL_RESULTS);
  if (!result) throw fail("invalid_result");
  await ucode.create("verification_call", {
    verification_request_id: row.guid,
    result,
    note: text(input.note, 300),
    moderator_id: me.user.id,
    moderator_name: actor(me),
  });
  if (result.startsWith("Reached") && row.status === "new") await ucode.update("verification_request", row.guid, { status: "called" });
  return getRequest(code);
}

/** A moderator decides. Rejection needs a comment the factory will read. */
export async function decide(code: string, me: Me, input: Record<string, unknown>): Promise<VerificationRequest> {
  const row = await findRow(code);
  if (!OPEN.includes(row.status ?? "")) throw fail("request_closed", 409);
  const decision = oneOf(input.decision, DECISIONS);
  if (!decision) throw fail("invalid_decision");
  const comment = text(input.comment, 1000);
  if (decision === "rejected" && !comment) throw fail("comment_required");
  if (!row.organisation_id) throw fail("no_organisation", 409);

  // The passport status first: if the second write fails, the request is still
  // open and deciding again repeats the same change.
  if (decision !== "rejected") await ucode.update("organisation", row.organisation_id, { maker_status: decision });
  await ucode.update("verification_request", row.guid, {
    status: decision === "rejected" ? "rejected" : "approved",
    decision,
    decision_comment: comment,
    decided_at: new Date().toISOString(),
    decided_by_id: me.user.id,
    decided_by_name: actor(me),
    stage: "decision",
  });
  await addEvent(row.guid, "decision", actor(me), comment);
  return getRequest(code);
}
