/**
 * Tenders: a buyer publishes what it wants made, factories answer with a
 * proposal, the buyer picks one.
 *
 * ucode tables: `tender` (linked to the buyer company), `tender_proposal`
 * (linked to the tender and to the factory, one row per pair) and
 * `tender_file` (the buyer's files and the factories', stored encrypted like
 * every uploaded file).
 *
 * Who sees what:
 *  - the buyer company sees its own tenders. Until the deadline it knows how
 *    many proposals there are and nothing else: proposals are sealed while
 *    factories can still change them. After it, the buyer reads them all. A
 *    factory's name stays hidden until the buyer opens its passport, as in the
 *    catalog; the terms, comment and files of its proposal are shown.
 *  - a factory whose capacity B2Tex has confirmed sees every tender that still
 *    takes proposals, and afterwards only those it answered. It never sees
 *    another factory's proposal, name or price: only how many there are.
 *  - B2Tex staff see everything and can close a tender; they change nothing else.
 *
 * Choosing a winner starts the order the two sides then track (orders.ts).
 *
 * ucode has no transactions. Decisions on one tender run one at a time (see
 * queue.ts), and the award is one write to the tender's own row: that row says
 * who won, and what the proposals' rows say follows from it (`statusOf`).
 */
import "server-only";
import { INCOTERMS } from "@/data/requests";
import {
  ANSWER_STATUSES,
  BUYER_ROLES,
  COUNTRIES,
  OTHER_CHOSEN,
  PAYMENT_KINDS,
  PROPOSAL_PAYMENTS,
  PROPOSAL_SLOTS,
  PROPOSAL_STATUSES,
  REJECT_REASONS,
  SAMPLE_TYPES,
  STANDARDS,
  TENDER_RULES,
  TENDER_SLOTS,
  fromTashkent,
  holdsCertificate,
  paymentText,
  toPrice,
  type AnswerBlock,
  type Proposal,
  type ProposalStatus,
  type SpecSection,
  type Tender,
  type TenderConditions,
  type TenderDetails,
  type TenderFile,
  type TenderPayment,
  type TenderSpec,
  type TenderStage,
  type TzTemplate,
} from "@/data/tenders";
import type { MakerStatus, Me } from "@/data/types";
import { HttpError, fail, int, notFound, oneOf, text } from "./api";
import { validCertificatesOf } from "./certificates";
import { isListed, isOpenTo, unlockedIds } from "./factories";
import { readDocument, readEncrypted, storeEncrypted, type Download } from "./files";
import { allow } from "./http";
import { orderCodeOfTender, orderForTender } from "./orders";
import { iso, toCompany, type OrgRow } from "./orgs";
import { inOrder } from "./queue";
import { templateForTender } from "./templates";
import { storage, ucode } from "./ucode";

type TenderRow = {
  guid: string;
  code?: string | null;
  /** The buyer company. */
  organisation_id?: string | null;
  organisation_id_data?: OrgRow | null;
  title?: string | null;
  spec?: string | null;
  conditions?: string | null;
  quantity?: number | null;
  target_price?: string | null;
  incoterms?: string | null;
  deadline_at?: string | null;
  status?: string | null;
  buyer_org_name?: string | null;
  buyer_country?: string | null;
  winner_proposal_id?: string | null;
  award_price?: string | null;
  awarded_at?: string | null;
  closed_at?: string | null;
  closed_by?: string | null;
  close_reason?: string | null;
  created_at?: string | null;
};

type ProposalRow = {
  guid: string;
  tender_id?: string | null;
  /** The factory. */
  organisation_id?: string | null;
  organisation_id_data?: OrgRow | null;
  unit_price?: string | null;
  moq?: number | null;
  sample_lead_days?: number | null;
  bulk_lead_days?: number | null;
  capacity?: string | null;
  incoterms?: string | null;
  payment?: string | null;
  valid_until?: string | null;
  compliance?: string | null;
  comment?: string | null;
  status?: string | null;
  reject_reason?: string | null;
  sample_requested_at?: string | null;
  sample_sent_at?: string | null;
  sample_note?: string | null;
  sent_by_name?: string | null;
  sent_at?: string | null;
  created_at?: string | null;
};

type FileRow = {
  guid: string;
  tender_id?: string | null;
  proposal_id?: string | null;
  slot?: string | null;
  file_name?: string | null;
  mime?: string | null;
  size?: number | null;
  storage_id?: string | null;
  storage_name?: string | null;
  storage_link?: string | null;
  created_at?: string | null;
};

const WINDOW = 10 * 60_000;
const DAY = 86_400_000;
const CODE = /^TN-\d{1,9}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const actor = (me: Me) => me.user.name || me.user.email;
const whole = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.trunc(v) : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const parse = (raw: string | null | undefined): unknown => {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null; // an unreadable value is shown as empty
  }
};
/** The values of `allowed` that `v` holds, in the order of `allowed`. */
const chosen = (v: unknown, allowed: readonly string[]) => allowed.filter((a) => list(v).includes(a));

/* ---------- who is asking ---------- */

type Who = { side: "buyer" | "maker" | "staff"; orgId: string; makerStatus: MakerStatus | null };

/**
 * The side of a tender the user is on, and their company. A factory gets
 * tenders once its capacity is confirmed, as its menu says; before that the
 * section is closed here too.
 */
function sideOf(me: Me): Who {
  if (me.role === "admin") return { side: "staff", orgId: "", makerStatus: null };
  if (me.role === "buyer" && me.org?.kind === "buyer") return { side: "buyer", orgId: me.org.id, makerStatus: null };
  if (me.role === "maker" && me.org?.kind === "maker") {
    if (me.org.makerStatus !== "verified" && me.org.makerStatus !== "audited") throw fail("locked", 403);
    return { side: "maker", orgId: me.org.id, makerStatus: me.org.makerStatus };
  }
  throw fail("forbidden", 403);
}

/* ---------- shapes ---------- */

/** Where a tender stands. Whether proposals are still taken follows from the clock, not from a stored value. */
const stageOf = (t: TenderRow, now = Date.now()): TenderStage => (t.status === "awarded" ? "awarded" : t.status === "closed" ? "closed" : Date.parse(iso(t.deadline_at)) > now ? "collecting" : "review");

/** A tender takes proposals only while its buyer company is on B2Tex. */
const buyerActive = (t: TenderRow) => Boolean(t.organisation_id_data) && t.organisation_id_data!.kind === "buyer" && t.organisation_id_data!.status !== "blocked";

/**
 * A proposal's status. Once the tender is awarded, its own row says who won:
 * that proposal is the winner and every other one is rejected, whatever their
 * rows still say.
 */
function statusOf(p: ProposalRow, t: TenderRow): ProposalStatus {
  if (t.status === "awarded") return p.guid === t.winner_proposal_id ? "won" : "rejected";
  const s = PROPOSAL_STATUSES.find((x) => x === p.status) ?? "sent";
  return s === "won" ? "sent" : s;
}

function parseSpec(raw: string | null | undefined): TenderSpec {
  const v = record(parse(raw));
  const sections: SpecSection[] = list(v.sections).map((s) => {
    const r = record(s);
    return {
      name: str(r.name),
      about: str(r.about),
      kind: r.kind === "checks" ? "checks" : "fields",
      fields: list(r.fields).map((f) => ({ label: str(record(f).label), value: str(record(f).value), typed: record(f).typed === true })),
      checks: list(r.checks).filter((c): c is string => typeof c === "string"),
    };
  });
  return { template: str(v.template), path: list(v.path).filter((p): p is string => typeof p === "string"), sections, extra: str(v.extra) };
}

function parseConditions(raw: string | null | undefined): TenderConditions {
  const v = record(parse(raw));
  const pay = record(v.payment);
  const payment: TenderPayment = { kind: oneOf(pay.kind, PAYMENT_KINDS) ?? "other", days: whole(pay.days) || null, text: str(pay.text) };
  return {
    country: str(v.country),
    place: str(v.place),
    mapUrl: str(v.mapUrl),
    standards: chosen(v.standards, STANDARDS),
    certificate: oneOf(v.certificate, STANDARDS) ?? "",
    payment,
    sampleSend: v.sampleSend === true,
    sampleAddress: str(v.sampleAddress),
    sampleMeet: v.sampleMeet === true,
    sampleDeadlineAt: str(v.sampleDeadlineAt),
    sampleTypes: chosen(v.sampleTypes, SAMPLE_TYPES),
    role: str(v.role),
  };
}

function toTender(t: TenderRow, proposals: ProposalRow[], who: Who): Tender {
  const stage = stageOf(t);
  const conditions = parseConditions(t.conditions);
  // A factory that is no longer on B2Tex does not count for the buyer or for other factories.
  const counted = who.side === "staff" ? proposals : proposals.filter((p) => isListed(p.organisation_id_data));
  const own = who.side === "maker" ? proposals.find((p) => p.organisation_id === who.orgId) : undefined;
  const quantity = whole(t.quantity);
  const target = t.target_price ?? "";
  // The winning price is the buyer's and the winner's business: other factories do not get it.
  const award = stage === "awarded" && who.side !== "maker" ? (t.award_price ?? "") : "";
  const price = Number(award || target);
  const buyer = t.organisation_id_data;
  return {
    code: t.code ?? "",
    title: t.title ?? "",
    category: parseSpec(t.spec).path,
    stage,
    quantity,
    targetPrice: target,
    incoterms: t.incoterms ?? "",
    payment: paymentText(conditions.payment),
    paymentTyped: conditions.payment.kind === "other",
    certificate: conditions.certificate,
    deadlineAt: iso(t.deadline_at),
    createdAt: iso(t.created_at),
    buyer: { code: who.side === "staff" ? (buyer?.code ?? "") : "", name: buyer?.name ?? t.buyer_org_name ?? "", country: buyer?.country ?? t.buyer_country ?? "", role: conditions.role },
    proposals: counted.length,
    shortlisted: counted.filter((p) => Boolean(p.sample_requested_at)).length,
    value: price > 0 && quantity ? Math.round(quantity * price * 100) / 100 : null,
    awardPrice: award,
    awardedAt: stage === "awarded" ? iso(t.awarded_at) : "",
    closedAt: stage === "closed" ? iso(t.closed_at) : "",
    closedBy: stage !== "closed" ? "" : t.closed_by === "staff" ? "staff" : "buyer",
    mine: own ? { status: statusOf(own, t), sentAt: iso(own.sent_at ?? own.created_at), sampleSentAt: iso(own.sample_sent_at) } : null,
  };
}

/** What the screens may know about a file: never where it is stored, and not who uploaded it. */
const toFile = (f: FileRow): TenderFile => ({ id: f.guid, slot: f.slot ?? "", fileName: f.file_name ?? "", mime: f.mime ?? "", size: typeof f.size === "number" ? f.size : 0, createdAt: iso(f.created_at) });

/** `named`: the asker may know who the factory is. `person`: and who sent the proposal. */
function toProposal(p: ProposalRow, t: TenderRow, files: TenderFile[], sections: number, see: { named: boolean; unlocked: boolean; person: boolean }): Proposal {
  const o = p.organisation_id_data;
  const c = o ? toCompany(o) : null;
  const status = statusOf(p, t);
  const meets = list(parse(p.compliance));
  return {
    id: p.guid,
    factory: {
      code: c?.code ?? "",
      name: see.named ? (c?.name ?? "") : null,
      unlocked: see.unlocked,
      makerStatus: c?.makerStatus ?? "basic",
      city: c?.city ?? "",
      region: c?.region ?? "",
      rating: typeof o?.trust_rating === "number" ? o.trust_rating : null,
      listed: isListed(o),
    },
    status,
    unitPrice: p.unit_price ?? "",
    moq: whole(p.moq),
    sampleLeadDays: whole(p.sample_lead_days),
    bulkLeadDays: whole(p.bulk_lead_days),
    capacity: p.capacity ?? "",
    incoterms: p.incoterms ?? "",
    payment: p.payment ?? "",
    validUntil: p.valid_until ?? "",
    // One answer per section of the specification; a section the factory said nothing about counts as met.
    compliance: Array.from({ length: sections }, (_, i) => meets[i] !== false),
    comment: p.comment ?? "",
    sentAt: iso(p.sent_at ?? p.created_at),
    sentBy: see.person ? (p.sent_by_name ?? "") : "",
    // The buyer's own reason, or the one every other proposal gets when a winner is chosen.
    rejectReason: status !== "rejected" ? "" : p.status === "rejected" && p.reject_reason ? p.reject_reason : OTHER_CHOSEN,
    sampleRequestedAt: iso(p.sample_requested_at),
    sampleSentAt: iso(p.sample_sent_at),
    sampleNote: p.sample_note ?? "",
    files,
  };
}

/* ---------- reading ---------- */

const fileRows = (tenderId: string) => ucode.listAll<FileRow>("tender_file", { tender_id: [tenderId] });
const proposalRows = (tenderId: string) => ucode.listAll<ProposalRow>("tender_proposal", { tender_id: [tenderId] });
const freshTender = async (guid: string) => (await ucode.list<TenderRow>("tender", { guid: [guid] }, 1))[0];

/** A factory's proposal rows on a tender, the oldest first. There should be one. */
const ownRows = async (tenderId: string, orgId: string) =>
  (await ucode.list<ProposalRow>("tender_proposal", { tender_id: [tenderId], organisation_id: [orgId] }, 20)).sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));

/** The proposals of these tenders (of every tender when `tenderIds` is left out). */
async function proposalsOf(tenderIds?: string[]): Promise<ProposalRow[]> {
  if (!tenderIds) return ucode.listAll<ProposalRow>("tender_proposal");
  const out: ProposalRow[] = [];
  for (let i = 0; i < tenderIds.length; i += 100) out.push(...(await ucode.listAll<ProposalRow>("tender_proposal", { tender_id: tenderIds.slice(i, i + 100) })));
  return out;
}

const newestFirst = (a: Tender, b: Tender) => b.createdAt.localeCompare(a.createdAt);

/**
 * The asker's tenders, the newest first: a buyer company's own, for a factory
 * the ones that still take proposals and the ones it answered, for B2Tex staff
 * all of them.
 */
export async function listTenders(me: Me): Promise<Tender[]> {
  const who = sideOf(me);
  const rows = await ucode.listAll<TenderRow>("tender", who.side === "buyer" ? { organisation_id: [who.orgId] } : {});
  const proposals = await proposalsOf(who.side === "buyer" ? rows.map((t) => t.guid) : undefined);
  const of = (t: TenderRow) => proposals.filter((p) => p.tender_id === t.guid);
  const shown = who.side !== "maker" ? rows : rows.filter((t) => of(t).some((p) => p.organisation_id === who.orgId) || (stageOf(t) === "collecting" && buyerActive(t)));
  return shown.map((t) => toTender(t, of(t), who)).sort(newestFirst);
}

/** Every tender of a buyer company, the newest first. For B2Tex staff. */
export async function tendersOfBuyer(buyerOrgId: string): Promise<Tender[]> {
  const rows = await ucode.listAll<TenderRow>("tender", { organisation_id: [buyerOrgId] });
  const proposals = await proposalsOf(rows.map((t) => t.guid));
  const staff: Who = { side: "staff", orgId: "", makerStatus: null };
  return rows.map((t) => toTender(t, proposals.filter((p) => p.tender_id === t.guid), staff)).sort(newestFirst);
}

/** How many tenders each buyer company has published, by company id. */
export async function tenderCountsByBuyer(): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const t of await ucode.listAll<TenderRow>("tender")) if (t.organisation_id) counts.set(t.organisation_id, (counts.get(t.organisation_id) ?? 0) + 1);
  return counts;
}

/** Why this factory cannot send or change a proposal now; "" when it can. */
async function answerBlock(t: TenderRow, who: Who): Promise<AnswerBlock> {
  if (stageOf(t) !== "collecting") return "closed";
  if (!buyerActive(t)) return "buyer";
  if (!who.makerStatus || !ANSWER_STATUSES.includes(who.makerStatus)) return "status";
  const certificate = parseConditions(t.conditions).certificate;
  if (certificate && !holdsCertificate(certificate, await validCertificatesOf(who.orgId))) return "certificate";
  return "";
}

function blockError(block: AnswerBlock, t: TenderRow): HttpError {
  if (block === "buyer") return fail("buyer_unavailable", 409);
  if (block === "status") return fail("status_required", 403);
  if (block === "certificate") return fail("certificate_required", 403, { certificate: parseConditions(t.conditions).certificate });
  return fail("proposals_closed", 409);
}

/** How many tenders wait for the asker, for the menu badge. */
export async function tendersWaiting(me: Me): Promise<number> {
  let who: Who;
  try {
    who = sideOf(me);
  } catch (e) {
    // The menu asks this for every user: a factory whose section is still closed has nothing waiting.
    if (e instanceof HttpError && e.code === "locked") return 0;
    throw e;
  }
  if (who.side === "staff") return 0;
  const tenders = await listTenders(me);
  // A buyer: tenders whose proposals it can read and has not settled.
  if (who.side === "buyer") return tenders.filter((t) => t.stage === "review" && t.proposals > 0).length;
  // A factory: tenders it may still answer and has not, and samples it was asked for and has not sent.
  const mayAnswer = Boolean(who.makerStatus) && ANSWER_STATUSES.includes(who.makerStatus!);
  const held = tenders.some((t) => t.certificate) ? await validCertificatesOf(who.orgId) : [];
  return tenders.filter((t) => (t.stage === "collecting" && !t.mine && mayAnswer && (!t.certificate || holdsCertificate(t.certificate, held))) || (t.stage === "review" && t.mine?.status === "shortlisted" && !t.mine.sampleSentAt)).length;
}

/** Finds a tender the asker may see. Someone else's tender does not exist for them. */
async function load(me: Me, code: string): Promise<{ row: TenderRow; who: Who; proposals: ProposalRow[] }> {
  const who = sideOf(me);
  if (!CODE.test(code)) throw notFound();
  const row = (await ucode.list<TenderRow>("tender", { code: [code] }, 1))[0];
  if (!row || (who.side === "buyer" && row.organisation_id !== who.orgId)) throw notFound();
  const proposals = await proposalRows(row.guid);
  // A factory sees a tender while it takes proposals, and afterwards only if it sent one.
  if (who.side === "maker" && !proposals.some((p) => p.organisation_id === who.orgId) && !(stageOf(row) === "collecting" && buyerActive(row))) throw notFound();
  return { row, who, proposals };
}

/** Winner first, then the shortlisted, the undecided and the rejected; cheaper first within each. */
const RANK: Record<ProposalStatus, number> = { won: 0, shortlisted: 1, sent: 2, rejected: 3 };
const byRank = (a: Proposal, b: Proposal) => RANK[a.status] - RANK[b.status] || Number(a.unitPrice) - Number(b.unitPrice) || a.sentAt.localeCompare(b.sentAt);

async function details(row: TenderRow, proposals: ProposalRow[], who: Who): Promise<TenderDetails> {
  const stage = stageOf(row);
  const spec = parseSpec(row.spec);
  const files = await fileRows(row.guid);
  const filesOf = (proposalId: string) => files.filter((f) => (f.proposal_id ?? "") === proposalId).map(toFile).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const shape = (p: ProposalRow, see: { named: boolean; unlocked: boolean; person: boolean }) => toProposal(p, row, filesOf(p.guid), spec.sections.length, see);

  let shown: Proposal[] | null = null;
  let mine: Proposal | null = null;
  let cannotAnswer: AnswerBlock = "";
  if (who.side === "staff") {
    shown = proposals.map((p) => shape(p, { named: true, unlocked: false, person: true }));
  } else if (who.side === "buyer") {
    // Sealed until the deadline: the buyer knows how many proposals there are, not what they say.
    if (stage !== "collecting") {
      const open = await unlockedIds(who.orgId);
      const isOpen = (p: ProposalRow) => open.has(p.organisation_id ?? "");
      shown = proposals.filter((p) => isListed(p.organisation_id_data)).map((p) => shape(p, { named: isOpen(p), unlocked: isOpen(p), person: false }));
    }
  } else {
    const own = proposals.find((p) => p.organisation_id === who.orgId);
    mine = own ? shape(own, { named: true, unlocked: false, person: true }) : null;
    cannotAnswer = await answerBlock(row, who);
  }
  return {
    tender: toTender(row, proposals, who),
    spec,
    conditions: parseConditions(row.conditions),
    files: filesOf(""),
    proposals: shown ? shown.sort(byRank) : null,
    mine,
    cannotAnswer,
    closeReason: who.side !== "maker" && stage === "closed" ? (row.close_reason ?? "") : "",
    // The order is the buyer's and the winner's: a factory that lost does not learn of it.
    order: stage === "awarded" && (who.side !== "maker" || mine?.status === "won") ? await orderCodeOfTender(row.guid) : "",
  };
}

/** One tender, with what the asker may see of its proposals. */
export async function getTender(me: Me, code: string): Promise<TenderDetails> {
  const { row, who, proposals } = await load(me, code);
  return details(row, proposals, who);
}

/** The tender as it is now, for the answer to a write. The asker's access was checked when the write began. */
async function current(tenderId: string, who: Who): Promise<TenderDetails> {
  const row = await freshTender(tenderId);
  if (!row) throw notFound();
  return details(row, await proposalRows(tenderId), who);
}

/* ---------- publishing ---------- */

/** The specification as it will be kept: the template's sections with the buyer's values and ticks. */
function buildSpec(tpl: TzTemplate, valuesInput: unknown, checksInput: unknown, extraInput: unknown): TenderSpec {
  const values = record(valuesInput);
  const checks = record(checksInput);
  const sections: SpecSection[] = tpl.sec.map((s, si) => {
    if (s.k !== "f") {
      // A requirement the form did not mention stays as the template has it.
      const ticked = s.items.filter((it, ii) => (typeof checks[`${si}-${ii}`] === "boolean" ? checks[`${si}-${ii}`] : Boolean(it.on)));
      return { name: s.n, about: s.d, kind: "checks", fields: [], checks: ticked.map((it) => it.l) };
    }
    const fields = s.items.map((it, ii) => {
      const given = values[`${si}-${ii}`];
      if (typeof given === "string" && given.trim().length > TENDER_RULES.valueMax) throw fail("invalid_field", 400, { field: it.l });
      // A field the form did not mention keeps the template's value, or its first choice.
      const value = typeof given === "string" ? given.trim() : it.v || (it.o ? it.o[0] : "");
      if (it.t === "select" && value && !(it.o ?? []).includes(value)) throw fail("invalid_field", 400, { field: it.l });
      if (it.req && !value) throw fail("field_required", 400, { field: it.l });
      // The buyer's own words, unless the value is one of the template's choices or its own text.
      return { label: it.l, value, typed: it.t !== "select" && value !== (it.v ?? "") };
    });
    return { name: s.n, about: s.d, kind: "fields", fields, checks: [] };
  });
  if (typeof extraInput === "string" && extraInput.trim().length > TENDER_RULES.extraMax) throw fail("invalid_field", 400, { field: "Additional requirements" });
  return { template: tpl.id, path: [...tpl.path], sections, extra: text(extraInput, TENDER_RULES.extraMax) };
}

/** A web address a person typed, or "" when it is not one. */
function webAddress(v: unknown): string {
  const t = text(v, 500);
  try {
    const u = new URL(t);
    return u.protocol === "https:" || u.protocol === "http:" ? t : "";
  } catch {
    return "";
  }
}

/** A buyer publishes a tender: a specification made from one of the templates, and the terms. */
export async function createTender(me: Me, input: Record<string, unknown>): Promise<TenderDetails> {
  const who = sideOf(me);
  if (who.side !== "buyer") throw fail("forbidden", 403);
  const tpl = await templateForTender(input.template);
  if (!tpl) throw fail("invalid_template");
  // The form keeps its values by position, so it must have been filled in for the template as it is now.
  if (input.templateVersion != null && input.templateVersion !== tpl.version) throw fail("form_changed", 409);
  const spec = buildSpec(tpl, input.values, input.checks, input.extra);

  const quantity = int(input.quantity, 1, TENDER_RULES.maxQuantity);
  if (quantity === null) throw fail("invalid_quantity");
  const targetPrice = toPrice(input.targetPrice);
  if (!targetPrice && text(input.targetPrice, 40)) throw fail("invalid_price");
  const now = Date.now();
  const deadline = fromTashkent(text(input.deadline, 16));
  if (!deadline || Date.parse(deadline) <= now || Date.parse(deadline) > now + TENDER_RULES.maxDays * DAY) throw fail("invalid_deadline");
  const incoterms = oneOf(input.incoterms, INCOTERMS);
  if (!incoterms) throw fail("invalid_incoterms");
  const country = oneOf(input.country, COUNTRIES);
  if (!country) throw fail("invalid_field", 400, { field: "Destination country" });
  const place = text(input.place, 200);
  if (!place) throw fail("place_required");
  const mapUrl = webAddress(input.mapUrl);
  if (!mapUrl) throw fail("map_required");
  const role = oneOf(
    input.role,
    BUYER_ROLES.map((r) => r[0])
  );
  if (!role) throw fail("invalid_field", 400, { field: "Your role in the order" });

  const pay = record(input.payment);
  const kind = oneOf(pay.kind, PAYMENT_KINDS);
  if (!kind) throw fail("invalid_payment");
  const days = kind === "post" && text(pay.days, 10) ? int(pay.days, 1, 365) : null;
  if (kind === "post" && text(pay.days, 10) && days === null) throw fail("invalid_payment");
  const payment: TenderPayment = { kind, days, text: kind === "other" ? text(pay.text, 120) : "" };
  if (kind === "other" && !payment.text) throw fail("invalid_payment");

  // A sample is due after the proposals are in.
  const sampleDeadline = text(input.sampleDeadline, 16) ? fromTashkent(text(input.sampleDeadline, 16)) : "";
  if (text(input.sampleDeadline, 16) && (!sampleDeadline || Date.parse(sampleDeadline) <= Date.parse(deadline))) throw fail("invalid_sample_deadline");

  const conditions: TenderConditions = {
    country,
    place,
    mapUrl,
    standards: chosen(input.standards, STANDARDS),
    certificate: oneOf(input.certificate, STANDARDS) ?? "",
    payment,
    sampleSend: input.sampleSend === true,
    sampleAddress: input.sampleSend === true ? text(input.sampleAddress, 200) : "",
    sampleMeet: input.sampleMeet === true,
    sampleDeadlineAt: sampleDeadline,
    sampleTypes: chosen(input.sampleTypes, SAMPLE_TYPES),
    role,
  };
  if (!allow("tender:" + who.orgId, 10, WINDOW)) throw fail("rate_limited", 429);

  // The product's name: the first field of the specification, in the buyer's words.
  const title = (spec.sections.find((s) => s.kind === "fields")?.fields[0]?.value || tpl.path[tpl.path.length - 1] || "").slice(0, 120);
  const created = await ucode.create<TenderRow>("tender", {
    organisation_id: who.orgId,
    title,
    template: tpl.id,
    category: tpl.path.join(" / "),
    spec: JSON.stringify(spec), // a JSON field holds a string
    conditions: JSON.stringify(conditions),
    quantity,
    target_price: targetPrice,
    incoterms,
    payment: paymentText(payment),
    deadline_at: deadline,
    status: "open",
    buyer_org_name: me.org?.name ?? "",
    buyer_country: me.org?.country ?? "",
    created_by_id: me.user.id,
    created_by_name: actor(me),
  });
  // Read it again: the answer to a create may lack the code and never holds the buyer company.
  return details((await freshTender(created.guid)) ?? created, [], who);
}

/* ---------- a factory's proposal ---------- */

/** The terms of a proposal, checked, as they are stored. */
function proposalTerms(input: Record<string, unknown>, sections: number) {
  const price = toPrice(input.price);
  if (!price) throw fail(text(input.price, 40) ? "invalid_price" : "price_required");
  const bulk = int(input.bulkLeadDays, 1, 730);
  if (bulk === null) throw fail("lead_time_required");
  // The next two may be left empty: stored as 0.
  const optional = (v: unknown, max: number, field: string) => {
    if (v === undefined || v === null || v === "" || v === 0) return 0;
    const n = int(v, 1, max);
    if (n === null) throw fail("invalid_field", 400, { field });
    return n;
  };
  const incoterms = oneOf(input.incoterms, INCOTERMS);
  if (!incoterms) throw fail("invalid_incoterms");
  const payment = oneOf(input.payment, PROPOSAL_PAYMENTS);
  if (!payment) throw fail("invalid_payment");
  const validUntil = text(input.validUntil, 10);
  // A date that exists and has not passed (a day of grace for time zones).
  if (validUntil && !(/^\d{4}-\d{2}-\d{2}$/.test(validUntil) && new Date(validUntil + "T00:00:00Z").toISOString().slice(0, 10) === validUntil && Date.parse(validUntil + "T00:00:00Z") > Date.now() - 2 * DAY))
    throw fail("invalid_field", 400, { field: "Offer valid until" });
  const meets = list(input.compliance);
  return {
    unit_price: price,
    moq: optional(input.moq, TENDER_RULES.maxQuantity, "MOQ, pcs"),
    sample_lead_days: optional(input.sampleLeadDays, 365, "Sample lead time, days"),
    bulk_lead_days: bulk,
    capacity: text(input.capacity, 80),
    incoterms,
    payment,
    valid_until: validUntil,
    compliance: JSON.stringify(Array.from({ length: sections }, (_, i) => meets[i] !== false)),
    comment: text(input.comment, TENDER_RULES.commentMax),
  };
}

/** Removes a stored file's row, then its bytes. */
async function dropFile(f: FileRow) {
  await ucode.remove("tender_file", f.guid);
  // The row first: a file left in storage is unreadable, a row without its file is a broken link.
  if (f.storage_id && f.storage_name) await storage.remove({ id: f.storage_id, name: f.storage_name }).catch(() => console.error(`[tenders] could not remove the stored bytes of file ${f.guid}`));
}

/** Removes a proposal with its files. */
async function dropProposal(p: ProposalRow) {
  for (const f of (await fileRows(p.tender_id ?? "")).filter((x) => x.proposal_id === p.guid)) await dropFile(f);
  await ucode.remove("tender_proposal", p.guid);
}

const proposalQueue = (tenderId: string, orgId: string) => `proposal:${tenderId}:${orgId}`;

/**
 * A factory sends its proposal, or changes the one it sent. Possible until the
 * tender's deadline; the buyer reads proposals only after it.
 */
export async function sendProposal(me: Me, code: string, input: Record<string, unknown>): Promise<TenderDetails> {
  const { row, who } = await load(me, code);
  if (who.side !== "maker") throw fail("forbidden", 403);
  const terms = proposalTerms(input, parseSpec(row.spec).sections.length);
  if (!allow("proposal:" + who.orgId, 30, WINDOW)) throw fail("rate_limited", 429);
  await inOrder(proposalQueue(row.guid, who.orgId), async () => {
    const tender = (await freshTender(row.guid)) ?? row;
    const block = await answerBlock(tender, who);
    if (block) throw blockError(block, tender);
    const sent = { ...terms, sent_by_id: me.user.id, sent_by_name: actor(me), sent_at: new Date().toISOString() };
    const mine = (await ownRows(row.guid, who.orgId))[0];
    if (mine) await ucode.update("tender_proposal", mine.guid, sent);
    else await ucode.create("tender_proposal", { tender_id: row.guid, organisation_id: who.orgId, status: "sent", ...sent });
    // One proposal per factory: if another server wrote one at the same moment, the oldest stays.
    for (const extra of (await ownRows(row.guid, who.orgId)).slice(1)) await dropProposal(extra);
  });
  return current(row.guid, who);
}

/** A factory takes its proposal back, with its files. Possible until the deadline. */
export async function withdrawProposal(me: Me, code: string): Promise<TenderDetails> {
  const { row, who } = await load(me, code);
  if (who.side !== "maker") throw fail("forbidden", 403);
  await inOrder(proposalQueue(row.guid, who.orgId), async () => {
    if (stageOf((await freshTender(row.guid)) ?? row) !== "collecting") throw fail("proposals_closed", 409);
    for (const p of await ownRows(row.guid, who.orgId)) await dropProposal(p);
  });
  return current(row.guid, who);
}

const tenderQueue = (tenderId: string) => `tender:${tenderId}`;

/** A factory that was asked for a sample says it has sent it, with a note for the buyer (a courier, a tracking number). */
export async function markSampleSent(me: Me, code: string, input: Record<string, unknown>): Promise<TenderDetails> {
  const { row, who } = await load(me, code);
  if (who.side !== "maker") throw fail("forbidden", 403);
  await inOrder(tenderQueue(row.guid), async () => {
    const tender = (await freshTender(row.guid)) ?? row;
    if (stageOf(tender) !== "review") throw fail("tender_closed", 409);
    const mine = (await ownRows(row.guid, who.orgId))[0];
    if (!mine || statusOf(mine, tender) !== "shortlisted") throw fail("not_invited", 409);
    await ucode.update("tender_proposal", mine.guid, { sample_sent_at: new Date().toISOString(), sample_note: text(input.note, 200) });
  });
  return current(row.guid, who);
}

/* ---------- the buyer's decisions ---------- */

/**
 * The buyer decides on a proposal, once the deadline has passed:
 *   shortlist  asks the factory for a sample (up to TENDER_RULES.maxShortlist factories)
 *   reject     with a reason the factory reads
 *   award      picks the winner; every other proposal is rejected
 * The winner's passport must be open to the buyer: a deal needs both sides
 * known, as a request to a factory does.
 */
export async function decideProposal(me: Me, code: string, action: "shortlist" | "reject" | "award", input: Record<string, unknown>): Promise<TenderDetails> {
  const { row, who } = await load(me, code);
  if (who.side !== "buyer") throw fail("forbidden", 403);
  const id = text(input.proposal, 40);
  if (!UUID.test(id)) throw notFound();
  if (!allow("decide:" + who.orgId, 120, WINDOW)) throw fail("rate_limited", 429);
  await inOrder(tenderQueue(row.guid), async () => {
    const tender = (await freshTender(row.guid)) ?? row;
    const stage = stageOf(tender);
    if (stage === "collecting") throw fail("proposals_sealed", 409);
    if (stage !== "review") throw fail("tender_closed", 409);
    const all = (await proposalRows(row.guid)).filter((p) => isListed(p.organisation_id_data));
    const p = all.find((x) => x.guid === id);
    if (!p) throw notFound();
    const status = statusOf(p, tender);
    const now = new Date().toISOString();
    const by = actor(me);

    if (action === "shortlist") {
      if (status !== "sent") throw fail("already_decided", 409);
      if (all.filter((x) => statusOf(x, tender) === "shortlisted").length >= TENDER_RULES.maxShortlist) throw fail("shortlist_full", 409);
      await ucode.update("tender_proposal", p.guid, { status: "shortlisted", sample_requested_at: now, decided_by_name: by });
      return;
    }
    if (status === "rejected") throw fail("already_decided", 409);
    if (action === "reject") {
      // One of the usual reasons, or the buyer's own words.
      const reason = oneOf(input.reason, REJECT_REASONS) ?? text(input.reason, 200);
      if (!reason) throw fail("reason_required");
      await ucode.update("tender_proposal", p.guid, { status: "rejected", reject_reason: reason, decided_at: now, decided_by_name: by });
      return;
    }
    if (!(await isOpenTo(who.orgId, p.organisation_id ?? ""))) throw fail("passport_required", 403, { factory: p.organisation_id_data?.code ?? "" });
    // This one write is the award. The proposals' rows are brought in line after it; if that
    // stops half-way, every reader still gets the right statuses from the tender's row.
    await ucode.update("tender", row.guid, { status: "awarded", winner_proposal_id: p.guid, award_price: p.unit_price ?? "", awarded_at: now, awarded_by_name: by });
    for (const x of await proposalRows(row.guid)) {
      const change = x.guid === p.guid ? { status: "won" } : x.status === "rejected" ? null : { status: "rejected", reject_reason: OTHER_CHOSEN };
      if (change) await ucode.update("tender_proposal", x.guid, { ...change, decided_at: now, decided_by_name: by }).catch(() => console.error(`[tenders] proposal ${x.guid} was not brought in line with the award`));
    }
    // The award starts the order both sides track. If this fails, either of them can start it from the tender's page.
    await orderForTender(row.guid, by).catch(() => console.error(`[tenders] the order of tender ${row.code} was not started`));
  });
  return current(row.guid, who);
}

/**
 * Closes a tender without a winner: the buyer its own (a reason is optional),
 * B2Tex staff any tender (a reason is required; the buyer reads it).
 */
export async function closeTender(me: Me, code: string, input: Record<string, unknown>): Promise<TenderDetails> {
  const { row, who } = await load(me, code);
  if (who.side === "maker") throw fail("forbidden", 403);
  const reason = text(input.reason, 200);
  if (who.side === "staff" && !reason) throw fail("reason_required");
  await inOrder(tenderQueue(row.guid), async () => {
    const tender = (await freshTender(row.guid)) ?? row;
    if (tender.status === "awarded" || tender.status === "closed") throw fail("tender_closed", 409);
    await ucode.update("tender", row.guid, { status: "closed", closed_at: new Date().toISOString(), closed_by: who.side === "staff" ? "staff" : "buyer", closed_by_name: actor(me), close_reason: reason });
  });
  return current(row.guid, who);
}

/* ---------- files ---------- */

/**
 * The buyer attaches a file to its tender, or a factory to its proposal.
 * Both only while the tender takes proposals: after the deadline the brief
 * and the proposals stay as they were read.
 */
export async function addTenderFile(me: Me, code: string, file: File, slotInput: unknown): Promise<TenderDetails> {
  const { row, who } = await load(me, code);
  if (who.side === "staff") throw fail("forbidden", 403);
  const doc = await readDocument(file);
  const isBuyer = who.side === "buyer";
  await inOrder(isBuyer ? `files:${row.guid}` : proposalQueue(row.guid, who.orgId), async () => {
    const tender = (await freshTender(row.guid)) ?? row;
    if (stageOf(tender) !== "collecting") throw fail("proposals_closed", 409);
    let proposalId = "";
    if (!isBuyer) {
      const block = await answerBlock(tender, who);
      if (block) throw blockError(block, tender);
      const mine = (await ownRows(row.guid, who.orgId))[0];
      if (!mine) throw fail("proposal_required", 409);
      proposalId = mine.guid;
    }
    if ((await fileRows(row.guid)).filter((f) => (f.proposal_id ?? "") === proposalId).length >= TENDER_RULES.maxFiles) throw fail("too_many_files", 409);
    const slot =
      oneOf(
        slotInput,
        (isBuyer ? TENDER_SLOTS : PROPOSAL_SLOTS).map((s) => s[0])
      ) ?? "other";
    const stored = await storeEncrypted(doc.bytes);
    try {
      await ucode.create("tender_file", {
        tender_id: row.guid,
        proposal_id: proposalId,
        slot,
        file_name: doc.fileName,
        mime: doc.mime,
        size: doc.bytes.length,
        storage_id: stored.id,
        storage_name: stored.name,
        storage_link: stored.link,
        uploaded_by_id: me.user.id,
        uploaded_by_name: actor(me),
      });
    } catch (e) {
      // Do not leave bytes in storage that no row points to.
      await storage.remove(stored).catch(() => undefined);
      throw e;
    }
  });
  return current(row.guid, who);
}

async function findFile(tenderId: string, id: string): Promise<FileRow> {
  if (!UUID.test(id)) throw notFound();
  const file = (await ucode.list<FileRow>("tender_file", { guid: [id] }, 1))[0];
  // A file of another tender does not exist here.
  if (!file || file.tender_id !== tenderId) throw notFound();
  return file;
}

/**
 * A file, decrypted. The buyer's files are for everyone who may see the
 * tender. A proposal's files are for its factory, for B2Tex staff, and for
 * the buyer once the deadline has passed: until then proposals are sealed.
 */
export async function openTenderFile(me: Me, code: string, id: string): Promise<Download> {
  const { row, who, proposals } = await load(me, code);
  const file = await findFile(row.guid, id);
  if (file.proposal_id) {
    const p = proposals.find((x) => x.guid === file.proposal_id);
    const mayOpen = Boolean(p) && (who.side === "staff" || (who.side === "maker" && p!.organisation_id === who.orgId) || (who.side === "buyer" && stageOf(row) !== "collecting" && isListed(p!.organisation_id_data)));
    if (!mayOpen) throw notFound();
  }
  if (!file.storage_link) throw notFound();
  return { bytes: await readEncrypted(file.storage_link), mime: file.mime || "application/octet-stream", name: file.file_name ?? "" };
}

/** The buyer takes back a file of its tender, or a factory one of its proposal, while the tender takes proposals. */
export async function removeTenderFile(me: Me, code: string, id: string): Promise<TenderDetails> {
  const { row, who, proposals } = await load(me, code);
  if (who.side === "staff") throw fail("forbidden", 403);
  const file = await findFile(row.guid, id);
  if (who.side === "maker") {
    const own = proposals.find((p) => p.organisation_id === who.orgId);
    // Another factory's file does not exist for this one; the buyer's file is not its to remove.
    if (file.proposal_id && file.proposal_id !== own?.guid) throw notFound();
    if (!file.proposal_id) throw fail("forbidden", 403);
  } else if (file.proposal_id) {
    // A factory's file: unseen while sealed, and never the buyer's to remove.
    throw stageOf(row) === "collecting" ? notFound() : fail("forbidden", 403);
  }
  if (stageOf(row) !== "collecting") throw fail("proposals_closed", 409);
  await dropFile(file);
  return current(row.guid, who);
}
