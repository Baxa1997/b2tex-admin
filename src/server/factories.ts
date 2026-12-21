/**
 * Factories as other companies see them: the buyer's catalog, the production
 * map and the passport pop-up.
 *
 * Who is shown. A factory is "listed" once B2Tex has confirmed its capacity
 * (verified or audited) and while it is not blocked. Buyers and other
 * manufacturers see listed factories only; B2Tex staff also see the ones on
 * basic registration.
 *
 * Buyer anonymity. Until a buyer company opens a factory's passport, the
 * answer holds a summary only: no name, contacts, export markets, lists or
 * photos. Opening costs the buyer company UNLOCK_PRICE tokens and is recorded
 * in the ucode table `factory_unlock`, one row per buyer company and factory.
 * Everything hidden is left out here, on the server; the screens have nothing
 * to hide.
 */
import "server-only";
import { isApproved, ratingOf, type Audit } from "@/data/audit";
import { CERTIFICATE_TYPES, type CertificateBase, type CertifiedFactory } from "@/data/certificates";
import { today } from "@/data/orders";
import { UNLOCK_PRICE, type FactoryDetails, type FactoryPassport, type FactoryPhoto, type FactorySummary } from "@/data/factories";
import type { Me } from "@/data/types";
import { fail, notFound } from "./api";
import { getAudit, getStandard, refreshStale, standardKey } from "./audit";
import { validCertificatesByFactory, validCertificatesInFull } from "./certificates";
import { allow } from "./http";
import { buyerRatings } from "./orders";
import { iso, toCompany, type OrgRow } from "./orgs";
import { publishedSections } from "./sections";
import { withWallet } from "./tokens";
import { ucode } from "./ucode";

type UnlockRow = { guid: string; organisation_id?: string | null; organisation_id_data?: OrgRow | null; buyer_org_id?: string | null };
type SectionRecord = { guid: string; organisation_id?: string | null; section?: string | null; rows?: string | null };
type RequestRow = { guid: string; organisation_id?: string | null; decision?: string | null; decided_at?: string | null };
type PhotoRow = { guid: string; title?: string | null; created_at?: string | null };

/** Shown to other companies: an active manufacturer whose capacity B2Tex has confirmed. */
export const isListed = (o: OrgRow | null | undefined): o is OrgRow =>
  Boolean(o) && o!.kind === "maker" && o!.status !== "blocked" && (o!.maker_status === "verified" || o!.maker_status === "audited");

/** Names in a stored list (export countries), whatever else is in the column. */
function namesIn(raw: string | null | undefined): string[] {
  try {
    const rows: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(rows)) return [];
    return rows.filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === "object").flatMap((r) => (typeof r.name === "string" && r.name.trim() ? [r.name.trim()] : []));
  } catch {
    return [];
  }
}

/** A row of the passport's certificate list (all of them confirmed by B2Tex) counts while it has no end date or the date has not passed. */
const validCertificate = (r: Record<string, unknown>) => typeof r.until !== "string" || !r.until || r.until >= today();

/** What the summary needs besides the company's own row. */
interface Extras {
  certificates: string[];
  exportCountries: string[];
  verifiedAt: string;
  auditedAt: string;
  /** What buyers gave the factory's orders, if any is rated. */
  buyers?: { average: number; count: number };
}

/** When B2Tex approved the company's verification and its audit: the latest of each. */
function decisionDates(requests: RequestRow[]): Pick<Extras, "verifiedAt" | "auditedAt"> {
  const latest = (decision: string) =>
    requests
      .filter((r) => r.decision === decision && r.decided_at)
      .map((r) => iso(r.decided_at))
      .sort()
      .pop() ?? "";
  return { verifiedAt: latest("verified"), auditedAt: latest("audited") };
}

/** `open`: the asker may know who the factory is. `unlocked`: a buyer company that has opened the passport. */
function toSummary(o: OrgRow, x: Extras, open: boolean, unlocked: boolean): FactorySummary {
  const c = toCompany(o);
  return {
    code: c.code,
    name: open ? c.name : null,
    unlocked,
    makerStatus: c.makerStatus,
    direction: c.direction,
    region: c.region,
    city: c.city,
    foundedYear: c.foundedYear,
    employees: c.employees,
    capacity: c.capacity,
    moq: c.moq,
    leadTime: c.leadTime,
    productionLines: c.productionLines,
    capacityReserve: c.capacityReserve,
    languages: c.languages,
    certificates: x.certificates,
    exportCountries: open ? x.exportCountries : null,
    rating: typeof o.trust_rating === "number" ? o.trust_rating : null,
    buyerRating: x.buyers?.average ?? null,
    ratedOrders: x.buyers?.count ?? 0,
    verifiedAt: x.verifiedAt,
    auditedAt: x.auditedAt,
    joinedAt: c.createdAt,
  };
}

const buyerOrg = (me: Me) => (me.role === "buyer" && me.org?.kind === "buyer" ? me.org.id : "");

/** Ids of the factories whose passports a buyer company has opened. */
export async function unlockedIds(buyerOrgId: string): Promise<Set<string>> {
  if (!buyerOrgId) return new Set();
  const rows = await ucode.listAll<UnlockRow>("factory_unlock", { buyer_org_id: [buyerOrgId] });
  return new Set(rows.map((r) => r.organisation_id ?? "").filter(Boolean));
}

/** Codes of the listed factories a buyer company has opened (for the signed-in profile). */
export async function unlockedCodes(me: Me): Promise<string[]> {
  const id = buyerOrg(me);
  if (!id) return [];
  const rows = await ucode.listAll<UnlockRow>("factory_unlock", { buyer_org_id: [id] });
  return [...new Set(rows.filter((r) => isListed(r.organisation_id_data)).map((r) => r.organisation_id_data?.code ?? "").filter(Boolean))];
}

/** Whether a buyer company may see the full passport of a factory: it is listed and the company has opened it. */
export async function isOpenTo(buyerOrgId: string, factoryId: string): Promise<boolean> {
  if (!buyerOrgId || !factoryId) return false;
  const rows = await ucode.list<UnlockRow>("factory_unlock", { buyer_org_id: [buyerOrgId], organisation_id: [factoryId] }, 1);
  return Boolean(rows[0]) && isListed(rows[0].organisation_id_data);
}

/**
 * The catalog and the map: every factory the asker may see, as summaries.
 * Best first: audited before verified, then by trust rating. Never by name,
 * which would give away the order of hidden names.
 */
export async function listFactories(me: Me): Promise<FactorySummary[]> {
  const staff = me.role === "admin";
  const [makers, blocks, sections, certificates, requests, unlocked, buyers] = await Promise.all([
    ucode.listAll<OrgRow>("organisation", staff ? { kind: ["maker"] } : { kind: ["maker"], maker_status: ["verified", "audited"] }),
    getStandard(),
    ucode.listAll<SectionRecord>("passport_section", { section: ["geo"] }),
    validCertificatesByFactory(),
    ucode.listAll<RequestRow>("verification_request", { status: ["approved"] }),
    unlockedIds(buyerOrg(me)),
    buyerRatings(),
  ]);
  const shown = makers.filter((o) => (staff ? o.status !== "blocked" : isListed(o)));
  await refreshStale(shown, blocks);

  const list = (orgId: string, section: string) => sections.find((s) => s.organisation_id === orgId && s.section === section)?.rows;
  return shown
    .map((o) => {
      const open = me.role !== "buyer" || unlocked.has(o.guid);
      const extras: Extras = {
        certificates: certificates.get(o.guid) ?? [],
        exportCountries: namesIn(list(o.guid, "geo")),
        ...decisionDates(requests.filter((r) => r.organisation_id === o.guid)),
        buyers: buyers.get(o.guid),
      };
      return toSummary(o, extras, open, me.role === "buyer" && unlocked.has(o.guid));
    })
    .sort((a, b) => Number(b.makerStatus === "audited") - Number(a.makerStatus === "audited") || (b.rating ?? -1) - (a.rating ?? -1) || a.code.localeCompare(b.code));
}

/**
 * The buyer's Certificate base: the listed factories that hold a valid
 * certificate, and how many hold each kind.
 *
 * A factory the buyer's company has not opened is there without its name, and
 * its certificates without number, issuer and last day: an issuer's public
 * registry lists holders by exactly these, so they would name the factory.
 * The kind, that it is valid, and when B2Tex checked it are for everyone.
 * Most certificates first; never by name, which would give away the order of
 * hidden names.
 */
export async function certificateBase(me: Me): Promise<CertificateBase> {
  const buyer = buyerOrg(me);
  if (!buyer) throw fail("forbidden", 403);
  const [makers, held, unlocked] = await Promise.all([
    ucode.listAll<OrgRow>("organisation", { kind: ["maker"], maker_status: ["verified", "audited"] }),
    validCertificatesInFull(),
    unlockedIds(buyer),
  ]);
  const factories = makers
    .filter(isListed)
    .flatMap((o): CertifiedFactory[] => {
      const certificates = held.get(o.guid) ?? [];
      if (!certificates.length) return [];
      const open = unlocked.has(o.guid);
      const c = toCompany(o);
      return [
        {
          code: c.code,
          name: open ? c.name : null,
          unlocked: open,
          makerStatus: c.makerStatus,
          direction: c.direction,
          region: c.region,
          city: c.city,
          certificates: certificates.map((x) => ({ name: x.name, state: x.state, checkedOn: x.checkedOn, number: open ? x.number : null, issuer: open ? x.issuer : null, expiresOn: open ? x.expiresOn : null })),
        },
      ];
    })
    .sort((a, b) => b.certificates.length - a.certificates.length || Number(b.makerStatus === "audited") - Number(a.makerStatus === "audited") || a.code.localeCompare(b.code));
  const kinds = CERTIFICATE_TYPES.map((kind): [string, number] => [kind, factories.filter((f) => f.certificates.some((x) => x.name === kind)).length]);
  return { factories, kinds };
}

/** A listed factory by its code. Throws "not found" for any other code, as if it did not exist. */
export async function listedByCode(code: string): Promise<OrgRow> {
  const org = code ? (await ucode.list<OrgRow>("organisation", { code: [code], kind: ["maker"] }, 1))[0] : undefined;
  if (!isListed(org)) throw notFound();
  return org;
}

/** What a buyer sees of the audit: the values B2Tex confirmed. Declared values, comments and evidence stay out. */
function confirmedOnly(a: Audit): Audit {
  const values: Audit["values"] = {};
  for (const [id, v] of Object.entries(a.values)) {
    const ok = isApproved(v.status);
    values[id] = { declared: "", confirmed: ok ? v.confirmed : "", status: v.status, factoryComment: "", auditorComment: "", evidenceFileId: "", declaredAt: "", checkedAt: ok ? v.checkedAt : "", checkedBy: "" };
  }
  return { blocks: a.blocks, values };
}

/**
 * One factory for a buyer: the summary, and the full published passport once
 * the buyer's company has opened it. A factory that is not listed does not
 * exist for buyers.
 */
export async function getFactory(me: Me, code: string): Promise<FactoryDetails> {
  const buyer = buyerOrg(me);
  if (!buyer) throw fail("forbidden", 403);
  const org = await listedByCode(code);
  const [open, published, audit, requests, buyers] = await Promise.all([
    isOpenTo(buyer, org.guid),
    publishedSections(org.guid),
    getAudit(org.guid),
    ucode.list<RequestRow>("verification_request", { organisation_id: [org.guid], status: ["approved"] }, 100),
    buyerRatings(org.guid),
  ]);

  // The rating comes from the values just read; keep the stored one in step.
  const rating = ratingOf(audit);
  const key = standardKey(audit.blocks);
  if (org.trust_rating !== rating || org.rating_key !== key) {
    await ucode.update("organisation", org.guid, { trust_rating: rating, rating_key: key });
    org.trust_rating = rating;
  }

  const names = (rows: Record<string, unknown>[], keep: (r: Record<string, unknown>) => boolean = () => true) => rows.filter(keep).flatMap((r) => (typeof r.name === "string" && r.name ? [r.name] : []));
  const extras: Extras = { certificates: [...new Set(names(published.sections.certs, validCertificate))], exportCountries: names(published.sections.geo), ...decisionDates(requests), buyers: buyers.get(org.guid) };
  const factory = toSummary(org, extras, open, open);
  if (!open) return { factory, passport: null };

  const photoRows = await ucode.list<PhotoRow>("company_file", { organisation_id: [org.guid], kind: ["photo"], status: ["approved"] }, 100);
  const photos: FactoryPhoto[] = photoRows.map((p) => ({ id: p.guid, title: p.title ?? "", createdAt: iso(p.created_at) })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const passport: FactoryPassport = {
    // The published fields. The company's id in ucode and the sample flag are nobody else's business.
    company: { ...toCompany(org), id: "", demo: false },
    sections: published.sections,
    iecaGrades: published.iecaGrades,
    audit: confirmedOnly(audit),
    photos,
  };
  return { factory, passport };
}

/**
 * A buyer company opens a factory's passport for UNLOCK_PRICE tokens. Opening
 * twice changes nothing and costs nothing.
 *
 * The tokens are taken first, inside the company's wallet queue (see
 * tokens.ts), so two clicks at once pay once. If the passport then cannot be
 * recorded as open, the charge is removed; if even that fails, the charge
 * stays and the next attempt opens the passport without charging again.
 */
export async function unlockFactory(me: Me, code: string): Promise<FactoryDetails> {
  const buyer = buyerOrg(me);
  if (!buyer) throw fail("forbidden", 403);
  const org = await listedByCode(code);
  await withWallet(buyer, async (wallet) => {
    if (await isOpenTo(buyer, org.guid)) return;
    if (!allow("unlock:" + buyer, 30, 10 * 60_000)) throw fail("rate_limited", 429);
    const by = { id: me.user.id, name: me.user.name || me.user.email };
    const charge = await wallet.take(UNLOCK_PRICE, { kind: "unlock", ref: org.guid, subject: org.code ?? "", note: org.name ?? "", actor: by });
    try {
      await ucode.create("factory_unlock", {
        organisation_id: org.guid,
        buyer_org_id: buyer,
        buyer_org_name: me.org?.name ?? "",
        user_id: by.id,
        user_name: by.name,
        tokens: UNLOCK_PRICE,
      });
    } catch (e) {
      await wallet.undo(charge).catch((x) => console.error("[tokens] a charge for a passport that was not opened could not be removed:", x instanceof Error ? x.message : x));
      throw e;
    }
  });
  return getFactory(me, code);
}
