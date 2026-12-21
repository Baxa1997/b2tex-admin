/**
 * The figures of the dashboards that no list on the page already holds: a
 * manufacturer's own (who opened its passport, its rating, certificates and
 * moderation state) and the platform's for B2Tex staff (companies, what waits
 * for a moderator, requests, tenders, orders, tokens).
 *
 * Everything is counted from the tables at the moment of asking; nothing is
 * stored. The buyer's dashboard needs no summary: it counts from its own
 * requests, tenders and orders.
 */
import "server-only";
import { isValid, needingAttention, stateOf } from "@/data/certificates";
import type { AdminSummary, MakerSummary } from "@/data/dashboard";
import { today } from "@/data/orders";
import type { MakerStatus, Me } from "@/data/types";
import { fail, notFound } from "./api";
import { getStandard, refreshStale } from "./audit";
import { certificatesWaiting, listCertificates } from "./certificates";
import { standsWaiting } from "./exhibitions";
import { listOrders } from "./orders";
import { getOrg, iso, type OrgRow } from "./orgs";
import { openChange } from "./passport";
import { resetRequestCount } from "./passwords";
import { listTenders } from "./tenders";
import { ucode } from "./ucode";
import { canApplyFor, requestsOfOrg } from "./verification";

type Dated = { guid: string; created_at?: string | null };
type UnlockRow = Dated & { organisation_id?: string | null };
type VerificationRow = Dated & { organisation_id?: string | null; status?: string | null; decision?: string | null; decided_at?: string | null };
type StatusRow = Dated & { status?: string | null; kind?: string | null; organisation_id_data?: OrgRow | null };
type RequestRow = Dated & { organisation_id?: string | null };
type EntryRow = Dated & { amount?: number | null; kind?: string | null };

const DAY = 86_400_000;
/** Whether a moment stored by ucode lies within the last `days` days. */
const within = (t: string | null | undefined, days: number) => Boolean(t) && Date.now() - Date.parse(iso(t)) < days * DAY;
/** The month of a moment in Tashkent, as "2026-12". */
const monthOf = (t: string | null | undefined) => (t ? new Date(Date.parse(iso(t)) + 5 * 3_600_000).toISOString().slice(0, 7) : "");

/** A manufacturer's own figures. */
export async function makerSummary(me: Me): Promise<MakerSummary> {
  if (me.role !== "maker" || !me.org || me.org.kind !== "maker") throw fail("forbidden", 403);
  const orgId = me.org.id;
  const [org, unlocks, certificates, change, requests, blocks] = await Promise.all([
    getOrg(orgId),
    ucode.listAll<UnlockRow>("factory_unlock", { organisation_id: [orgId] }),
    listCertificates(me),
    openChange(orgId),
    requestsOfOrg(orgId),
    getStandard(),
  ]);
  if (!org) throw notFound();
  // The stored rating may have been counted with an older audit standard.
  await refreshStale([org], blocks);
  const attention = needingAttention(certificates);
  const open = requests.find((r) => r.status === "new" || r.status === "called");
  return {
    opened: { total: unlocks.length, recent: unlocks.filter((u) => within(u.created_at, 30)).length },
    rating: typeof org.trust_rating === "number" ? org.trust_rating : null,
    certificates: {
      valid: certificates.filter((c) => isValid(c)).length,
      attention: attention.length,
      first: attention[0] ? { name: attention[0].name, state: stateOf(attention[0]) } : null,
    },
    change: change?.status ?? "",
    request: open ? { ask: open.ask, stage: open.stage } : null,
    canApplyFor: canApplyFor(org.maker_status ?? "basic", Boolean(open)),
  };
}

const statusOf = (o: OrgRow): MakerStatus => (o.maker_status === "verified" || o.maker_status === "audited" ? o.maker_status : "basic");

/** The platform's figures, for B2Tex staff. */
export async function adminSummary(me: Me): Promise<AdminSummary> {
  if (me.role !== "admin") throw fail("forbidden", 403);
  const [orgs, verifications, waitlist, changes, files, certificates, topups, passwords, requests, tenders, orders, entries, stands] = await Promise.all([
    ucode.listAll<OrgRow>("organisation"),
    ucode.listAll<VerificationRow>("verification_request"),
    ucode.listAll<StatusRow>("waitlist", { status: ["new", "contacted"] }),
    ucode.listAll<StatusRow>("passport_change", { status: ["sent"] }),
    ucode.listAll<StatusRow>("company_file", { status: ["pending"] }),
    certificatesWaiting(me),
    ucode.listAll<StatusRow>("token_topup", { status: ["pending"] }),
    resetRequestCount(),
    ucode.listAll<RequestRow>("buyer_request"),
    listTenders(me),
    listOrders(me),
    ucode.listAll<EntryRow>("token_entry"),
    standsWaiting(),
  ]);

  const makers = orgs.filter((o) => o.kind === "maker");
  const active = makers.filter((o) => o.status !== "blocked");
  const buyers = orgs.filter((o) => o.kind === "buyer");
  const count = (s: MakerStatus) => active.filter((o) => statusOf(o) === s).length;
  /** Companies B2Tex approved as verified or audited in the last 30 days. */
  const approvedLately = (decision: string) => new Set(verifications.filter((r) => r.status === "approved" && r.decision === decision && within(r.decided_at, 30)).map((r) => r.organisation_id)).size;

  const regions: AdminSummary["regions"] = {};
  for (const o of active) {
    const row = (regions[o.region ?? ""] ??= [0, 0, 0]);
    row[statusOf(o) === "audited" ? 2 : statusOf(o) === "verified" ? 1 : 0]++;
  }

  const toCheck = files.filter((f) => f.kind !== "evidence");
  /** The factory of the row that has waited longest. */
  const oldest = (rows: StatusRow[]) => [...rows].sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""))[0]?.organisation_id_data?.code ?? "";

  const recent = requests.filter((r) => within(r.created_at, 90));
  const perFactory = new Map<string, number>();
  for (const r of recent) if (r.organisation_id) perFactory.set(r.organisation_id, (perFactory.get(r.organisation_id) ?? 0) + 1);
  const top = [...perFactory]
    .flatMap(([id, n]) => {
      const o = makers.find((x) => x.guid === id);
      return o ? [{ code: o.code ?? "", name: o.name ?? "", region: o.region ?? "", makerStatus: statusOf(o), count: n }] : [];
    })
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code))
    .slice(0, 7);

  const year = Number(today().slice(0, 4));
  const thisYear = orders.filter((o) => o.status !== "cancelled" && monthOf(o.createdAt).startsWith(String(year)));
  const month = today().slice(0, 7);
  const added = entries.filter((e) => monthOf(e.created_at) === month && (e.amount ?? 0) > 0);
  const sum = (rows: EntryRow[]) => rows.reduce((a, e) => a + (e.amount ?? 0), 0);

  return {
    factories: {
      basic: count("basic"),
      verified: count("verified"),
      audited: count("audited"),
      blocked: makers.length - active.length,
      joined: makers.filter((o) => within(o.created_at, 30)).length,
      verifiedLately: approvedLately("verified"),
      auditedLately: approvedLately("audited"),
    },
    buyers: { total: buyers.length, joined: buyers.filter((o) => within(o.created_at, 30)).length },
    regions,
    waiting: {
      waitlist: waitlist.length,
      verification: verifications.filter((r) => r.status === "new" || r.status === "called").length,
      changes: changes.length,
      // Audit evidence is checked with its value, on the factory's audit tab.
      files: toCheck.length,
      certificates,
      topups: topups.length,
      passwords,
      stands,
      // Discrepancies no one at B2Tex has written on yet.
      orders: orders.reduce((a, o) => a + o.waiting, 0),
      changesAt: oldest(changes),
      filesAt: oldest(toCheck),
    },
    requests: { total: recent.length, top },
    tenders: { open: tenders.filter((t) => t.stage === "collecting" || t.stage === "review").length, deciding: tenders.filter((t) => t.stage === "review").length },
    orders: {
      year,
      started: thisYear.length,
      value: Math.round(thisYear.reduce((a, o) => a + o.value, 0)),
      running: orders.filter((o) => o.status === "contract" || o.status === "production").length,
    },
    tokens: {
      issued: sum(added),
      bought: sum(added.filter((e) => e.kind === "topup")),
      bonus: sum(added.filter((e) => e.kind === "welcome")),
      spent: -sum(entries.filter((e) => monthOf(e.created_at) === month && e.kind === "unlock" && (e.amount ?? 0) < 0)),
    },
  };
}
