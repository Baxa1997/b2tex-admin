/**
 * A buyer company's own profile (Buyer → My company).
 *
 * The profile is columns of the company's `organisation` row; the contact
 * person's name and position are on that person's own `portal_user` row. An
 * administrator of the company (see team.ts) saves the company's part, and
 * everyone their own name and position, at once: there is no moderation. Every save
 * adds a `company_change` row (what changed, from what to what, by whom and
 * why), which the company and B2Tex staff read.
 *
 * The company always comes from the session, never from what was sent.
 *
 * A company's name and country are also copied onto its requests, tenders,
 * orders and opened passports (a ucode table cannot hold two links to
 * `organisation`), so a change of either is written to those rows as well.
 */
import "server-only";
import { BUYER_TYPES, BUYING, COMPANY_RULES, type CompanyChange, type CompanyDetails, type CompanyPerson, type CompanyProfile, type ProfileField } from "@/data/company";
import type { Me } from "@/data/types";
import { fail, notFound, oneOf, text } from "./api";
import { LOGIN_TABLE, type UserRow, updateUser } from "./auth";
import { allow } from "./http";
import { getOrg, iso, type OrgRow } from "./orgs";
import { inOrder } from "./queue";
import { ucode } from "./ucode";

type ChangeRow = { guid: string; changes?: string | null; reason?: string | null; author_name?: string | null; created_at?: string | null };

const WINDOW = 10 * 60_000;
const R = COMPANY_RULES;

/* ---------- shapes ---------- */

const keysIn = (raw: string | null | undefined) => (raw ?? "").split(",").map((k) => k.trim());
/** The keys of BUYING among `keys`, each once, in the list's own order. */
const buyingOf = (keys: string[]) => BUYING.map(([key]) => key as string).filter((key) => keys.includes(key));

export const toProfile = (o: OrgRow): CompanyProfile => ({
  name: o.name ?? "",
  buyerType: oneOf(o.buyer_type, BUYER_TYPES) ?? "",
  country: o.country ?? "",
  city: o.city ?? "",
  website: o.website ?? "",
  phone: o.phone ?? "",
  telegram: o.telegram ?? "",
  whatsapp: o.whatsapp ?? "",
  about: o.about ?? "",
  buying: buyingOf(keysIn(o.buying)),
});

const FIELDS: ProfileField[] = ["name", "buyerType", "country", "city", "website", "phone", "telegram", "whatsapp", "about", "buying", "personName", "personPosition"];

function toChange(r: ChangeRow): CompanyChange {
  let changes: CompanyChange["changes"] = [];
  try {
    const v: unknown = r.changes ? JSON.parse(r.changes) : [];
    if (Array.isArray(v))
      changes = v
        .map((c) => (c && typeof c === "object" ? (c as Record<string, unknown>) : {}))
        .map((c) => ({ field: FIELDS.find((f) => f === c.field), from: typeof c.from === "string" ? c.from : "", to: typeof c.to === "string" ? c.to : "" }))
        .filter((c): c is CompanyChange["changes"][number] => Boolean(c.field));
  } catch {
    // an unreadable line is shown without its details
  }
  return { id: r.guid, at: iso(r.created_at), by: r.author_name ?? "", reason: r.reason ?? "", changes };
}

/** The saves of a company's profile, the newest first. */
export async function changesOfOrg(orgId: string): Promise<CompanyChange[]> {
  return (await ucode.listAll<ChangeRow>("company_change", { organisation_id: [orgId] }))
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
    .slice(0, 50)
    .map(toChange);
}

/* ---------- reading ---------- */

/** The company of the signed-in buyer. */
function ownOrgId(me: Me): string {
  if (me.role !== "buyer" || me.org?.kind !== "buyer") throw fail("forbidden", 403);
  return me.org.id;
}

const userRow = async (me: Me) => (await ucode.list<UserRow>(LOGIN_TABLE, { guid: [me.user.id] }, 1))[0];

async function details(org: OrgRow, user: UserRow | undefined): Promise<CompanyDetails> {
  const person: CompanyPerson = { name: user?.name ?? "", position: user?.position ?? "", email: user?.email ?? "" };
  return { code: org.code ?? "", company: toProfile(org), person, changes: await changesOfOrg(org.guid) };
}

/** The signed-in buyer's company, the person and the history of the profile. */
export async function getCompany(me: Me): Promise<CompanyDetails> {
  const [org, user] = await Promise.all([getOrg(ownOrgId(me)), userRow(me)]);
  if (!org) throw notFound();
  return details(org, user);
}

/* ---------- checking what was typed ---------- */

/** "novatex.com/eu" -> "https://novatex.com/eu"; "" stays ""; null for something that is not a web address. */
function toWebsite(v: unknown): string | null {
  const t = typeof v === "string" ? v.trim() : "";
  if (!t) return "";
  if (t.length > R.websiteMax || /\s/.test(t)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : "https://" + t);
    if ((u.protocol !== "https:" && u.protocol !== "http:") || !/^[^.]+(\.[^.]+)+$/.test(u.hostname) || u.username || u.password) return null;
    return `${u.protocol}//${u.host}${u.pathname === "/" ? "" : u.pathname}${u.search}`;
  } catch {
    return null;
  }
}

/** A phone number as typed, when it looks like one: digits with the usual signs between them. */
function toPhone(v: unknown): string | null {
  const t = text(v, R.phoneMax + 1).replace(/\s+/g, " ");
  if (!t) return "";
  return t.length <= R.phoneMax && /^\+?[\d\s().-]+$/.test(t) && t.replace(/\D/g, "").length >= 6 ? t : null;
}

/** "@novatex", "novatex" or "https://t.me/novatex" -> "@novatex". */
function toTelegram(v: unknown): string | null {
  const t = text(v, 80).replace(/^(https?:\/\/)?(t\.me|telegram\.me)\//i, "").replace(/^@/, "");
  if (!t) return "";
  return /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(t) ? "@" + t : null;
}

/** Two names are the same company's when they differ only in case, spaces and punctuation. */
const nameKey = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/* ---------- saving ---------- */

/**
 * Writes the company's new name and country onto the rows that carry a copy.
 * A row that could not be written is logged; it keeps the old name until the
 * profile is saved again.
 */
async function carryOver(orgId: string, name: string, country: string) {
  const copies: [table: string, column: string, change: Record<string, string>][] = [
    ["buyer_request", "buyer_org_id", { buyer_org_name: name, buyer_country: country }],
    ["trade_order", "buyer_org_id", { buyer_org_name: name, buyer_country: country }],
    ["tender", "organisation_id", { buyer_org_name: name, buyer_country: country }],
    ["factory_unlock", "buyer_org_id", { buyer_org_name: name }],
  ];
  for (const [table, column, change] of copies) {
    try {
      for (const row of await ucode.listAll<{ guid: string }>(table, { [column]: [orgId] })) await ucode.update(table, row.guid, change);
    } catch {
      console.error(`[company] the new name of company ${orgId} did not reach every row of ${table}`);
    }
  }
}

/**
 * A person of a buyer company saves its profile and their own name and
 * position. Only what differs is written, and noted in the history. A new
 * company name needs a reason, and must not be another company's.
 */
export async function saveCompany(me: Me, input: Record<string, unknown>): Promise<CompanyDetails> {
  const orgId = ownOrgId(me);
  const c = record(input.company);
  const p = record(input.person);

  const name = text(c.name, R.nameMax);
  if (!name) throw fail("name_required");
  const country = text(c.country, R.placeMax);
  if (!country) throw fail("country_required");
  const buyerType = c.buyerType === "" || c.buyerType == null ? "" : oneOf(c.buyerType, BUYER_TYPES);
  if (buyerType === null) throw fail("invalid_field", 400, { field: "Company type" });
  const website = toWebsite(c.website);
  if (website === null) throw fail("invalid_website");
  const phone = toPhone(c.phone);
  if (phone === null) throw fail("invalid_phone", 400, { field: "Phone" });
  const whatsapp = toPhone(c.whatsapp);
  if (whatsapp === null) throw fail("invalid_phone", 400, { field: "WhatsApp" });
  const telegram = toTelegram(c.telegram);
  if (telegram === null) throw fail("invalid_telegram");
  if (typeof c.about === "string" && c.about.trim().length > R.aboutMax) throw fail("invalid_field", 400, { field: "About the company" });
  const personName = text(p.name, R.personMax);
  if (!personName) throw fail("person_required");
  const next: CompanyProfile = {
    name,
    buyerType,
    country,
    city: text(c.city, R.placeMax),
    website,
    phone,
    telegram,
    whatsapp,
    about: text(c.about, R.aboutMax),
    buying: buyingOf(Array.isArray(c.buying) ? c.buying.filter((k): k is string => typeof k === "string") : []),
  };
  const nextPerson = { name: personName, position: text(p.position, R.personMax) };
  const reason = text(input.reason, R.reasonMax);
  if (!allow("company:" + me.user.id, 30, WINDOW)) throw fail("rate_limited", 429);

  return inOrder(`company:${orgId}`, async () => {
    const [org, user] = await Promise.all([getOrg(orgId), userRow(me)]);
    if (!org || !user) throw notFound();
    const was = toProfile(org);
    const said = (v: string | string[]) => (Array.isArray(v) ? v.join(",") : v);
    const changes: CompanyChange["changes"] = [];
    for (const field of ["name", "buyerType", "country", "city", "website", "phone", "telegram", "whatsapp", "about", "buying"] as const)
      if (said(was[field]) !== said(next[field])) changes.push({ field, from: said(was[field]), to: said(next[field]) });
    if ((user.name ?? "") !== nextPerson.name) changes.push({ field: "personName", from: user.name ?? "", to: nextPerson.name });
    if ((user.position ?? "") !== nextPerson.position) changes.push({ field: "personPosition", from: user.position ?? "", to: nextPerson.position });
    if (!changes.length) throw fail("nothing_to_send");
    const ofOrg = changes.some((x) => x.field !== "personName" && x.field !== "personPosition");
    // The company's own part is its administrators' to change. Asked of the row, not of the session's copy.
    if (ofOrg && user.company_role !== "admin") throw fail("manager_only", 403);

    const renamed = was.name !== next.name;
    if (renamed) {
      // The name is what factories read on a request: changing it is explained, and it cannot become another company's.
      if (!reason) throw fail("reason_required");
      if (nameKey(next.name) !== nameKey(was.name)) {
        const others = await ucode.listAll<OrgRow>("organisation");
        if (others.some((o) => o.guid !== orgId && nameKey(o.name ?? "") === nameKey(next.name))) throw fail("name_taken", 409);
      }
    }

    if (ofOrg)
      await ucode.update("organisation", orgId, {
        name: next.name,
        buyer_type: next.buyerType,
        country: next.country,
        city: next.city,
        website: next.website,
        phone: next.phone,
        telegram: next.telegram,
        whatsapp: next.whatsapp,
        about: next.about,
        buying: next.buying.join(","),
      });
    // Only these two columns: ucode writes just what is sent to a row of the sign-in table.
    if (changes.some((x) => x.field === "personName" || x.field === "personPosition")) await updateUser(user.guid, { name: nextPerson.name, position: nextPerson.position });
    try {
      await ucode.create("company_change", { organisation_id: orgId, changes: JSON.stringify(changes), reason, author_id: user.guid, author_name: nextPerson.name }); // a JSON field holds a string
    } catch {
      console.error(`[company] the history of company ${orgId} missed a line`);
    }
    if (renamed || was.country !== next.country) await carryOver(orgId, next.name, next.country);

    const fresh = await getOrg(orgId);
    return details(fresh ?? org, { ...user, ...nextPerson });
  });
}
