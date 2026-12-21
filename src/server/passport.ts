/**
 * A manufacturer's passport and its moderated edits.
 *
 * The `organisation` row holds the published fields and `passport_section` the
 * published lists. Edits are collected in one open `passport_change` row per
 * company (draft -> sent -> approved | returned) and are published only when a
 * moderator approves them.
 */
import "server-only";
import { COMPANY_FIELDS, type CompanyField, type CompanyValues, type Passport, type PassportChange } from "@/data/backend";
import { SECTIONS, isSectionKey, sameRows, type SectionKey, type Sections } from "@/data/passport";
import type { Me } from "@/data/types";
import { DIRN, REG } from "@/data/reference";
import { fail, int, notFound, text } from "./api";
import { getAudit } from "./audit";
import { filesOfOrg } from "./files";
import { COLUMN, getOrg, iso, toCompany, type OrgRow } from "./orgs";
import { cleanRows, proposedSections, publishSection, publishedSections } from "./sections";
import { canApplyFor, requestsOfOrg } from "./verification";
import { ucode } from "./ucode";

type ChangeRow = {
  guid: string;
  organisation_id?: string | null;
  changes?: string | null;
  status?: string | null;
  sent_at?: string | null;
  decided_at?: string | null;
  decision_comment?: string | null;
  submitted_by_name?: string | null;
  created_at?: string | null;
};

const OPEN = ["draft", "sent", "returned"];

/** What a batch proposes: new values of fields, and whole new versions of lists. */
type Proposal = { fields: CompanyValues; sections: Partial<Sections> };

/** Stored as one JSON object: the fields at the top level and the lists under `sections`. */
function parseChanges(raw: string | null | undefined): Proposal {
  try {
    const v: unknown = raw ? JSON.parse(raw) : {};
    if (!v || typeof v !== "object" || Array.isArray(v)) return { fields: {}, sections: {} };
    // Keep known fields and lists only, whatever was stored.
    const fields = Object.fromEntries(Object.entries(v).filter(([k]) => COMPANY_FIELDS.some((f) => f.key === k))) as CompanyValues;
    return { fields, sections: proposedSections((v as { sections?: unknown }).sections) };
  } catch {
    return { fields: {}, sections: {} };
  }
}

const toJson = (p: Proposal) => JSON.stringify({ ...p.fields, ...(Object.keys(p.sections).length ? { sections: p.sections } : {}) });

function toChange(r: ChangeRow): PassportChange {
  const p = parseChanges(r.changes);
  return {
    id: r.guid,
    status: r.status === "sent" ? "sent" : r.status === "returned" ? "returned" : "draft",
    changes: p.fields,
    sections: p.sections,
    sentAt: iso(r.sent_at),
    comment: r.status === "returned" ? (r.decision_comment ?? "") : "",
    submittedBy: r.submitted_by_name ?? "",
  };
}

async function changeRows(orgId: string): Promise<ChangeRow[]> {
  return ucode.list<ChangeRow>("passport_change", { organisation_id: [orgId] }, 200);
}

const newest = (rows: ChangeRow[]) => [...rows].sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))[0];

/** The company's open batch of edits, if any. */
export async function openChange(orgId: string): Promise<PassportChange | null> {
  const row = newest((await changeRows(orgId)).filter((r) => OPEN.includes(r.status ?? "")));
  return row ? toChange(row) : null;
}

const makerOrg = (me: Me) => {
  if (!me.org || me.org.kind !== "maker") throw fail("forbidden", 403);
  return me.org.id;
};

/** What the manufacturer sees on "Company & verification". */
export async function getPassport(me: Me): Promise<Passport> {
  const orgId = makerOrg(me);
  const [org, changes, requests, published, files, audit] = await Promise.all([
    getOrg(orgId),
    changeRows(orgId),
    requestsOfOrg(orgId),
    publishedSections(orgId),
    filesOfOrg(orgId),
    getAudit(orgId),
  ]);
  if (!org) throw notFound();
  const company = toCompany(org);
  const open = newest(changes.filter((r) => OPEN.includes(r.status ?? "")));
  const approved = changes.filter((r) => r.status === "approved").sort((a, b) => (b.decided_at ?? "").localeCompare(a.decided_at ?? ""))[0];
  const openRequest = requests.find((r) => r.status === "new" || r.status === "called");
  return {
    company,
    sections: published.sections,
    iecaGrades: published.iecaGrades,
    change: open ? toChange(open) : null,
    lastApprovedAt: iso(approved?.decided_at),
    request: openRequest ?? requests[0] ?? null,
    canApplyFor: canApplyFor(company.makerStatus, Boolean(openRequest)),
    files,
    audit,
  };
}

/** A web address typed by a person, as a full https address; "" when empty. Throws when it is not one. */
function cleanUrl(raw: unknown, field: CompanyField): string {
  const v = text(raw, 300);
  if (!v) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if ((url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") && !url.username && !url.password) return url.toString();
  } catch {
    // not an address: refused below
  }
  throw fail("invalid_field", 400, { field });
}

/** Checks and normalises values from an "Edit" form of the passport. Unknown keys are dropped. */
function clean(input: Record<string, unknown>): CompanyValues {
  const out: CompanyValues = {};
  for (const f of COMPANY_FIELDS) {
    if (!(f.key in input)) continue;
    const raw = input[f.key];
    if (f.kind === "number") {
      if (raw === "" || raw == null) out[f.key] = null;
      else {
        const n = int(raw, f.key === "foundedYear" ? 1800 : 0, f.max ?? 1_000_000);
        if (n === null) throw fail("invalid_field", 400, { field: f.key });
        out[f.key] = n;
      }
    } else if (f.kind === "region" || f.kind === "direction") {
      const v = text(raw, 40);
      if (v && !(v in (f.kind === "region" ? REG : DIRN))) throw fail("invalid_field", 400, { field: f.key });
      out[f.key] = v;
    } else if (f.kind === "url") {
      out[f.key] = cleanUrl(raw, f.key);
    } else {
      const v = text(raw, f.max ?? 200);
      if (f.required && !v) throw fail("invalid_field", 400, { field: f.key });
      out[f.key] = v;
    }
  }
  return out;
}

const same = (a: unknown, b: unknown) => (a ?? "") === (b ?? "");

/**
 * Saves an edit into the company's open batch, compared with what is published:
 * only real differences are kept, and a batch with nothing left is removed.
 * Saving after sending takes the batch back to draft, so the moderator never
 * approves something that has since changed.
 */
async function saveProposal(me: Me, edit: (p: Proposal, org: OrgRow, published: Sections) => void): Promise<void> {
  const orgId = makerOrg(me);
  const [org, rows, published] = await Promise.all([getOrg(orgId), changeRows(orgId), publishedSections(orgId)]);
  if (!org) throw notFound();
  const open = newest(rows.filter((r) => OPEN.includes(r.status ?? "")));
  const proposal = open ? parseChanges(open.changes) : { fields: {}, sections: {} };
  edit(proposal, org, published.sections);

  const now = org as Record<string, unknown>;
  const fields = Object.fromEntries(Object.entries(proposal.fields).filter(([k, v]) => !same(v, now[COLUMN[k as CompanyField]]))) as CompanyValues;
  const sections = Object.fromEntries(Object.entries(proposal.sections).filter(([k, v]) => isSectionKey(k) && !sameRows(v, published.sections[k]))) as Partial<Sections>;

  if (!Object.keys(fields).length && !Object.keys(sections).length) {
    if (open) await ucode.remove("passport_change", open.guid);
    return;
  }
  const row = {
    changes: toJson({ fields, sections }), // a JSON field holds a string
    summary: [...COMPANY_FIELDS.filter((f) => f.key in fields).map((f) => f.label), ...Object.keys(sections).map((k) => SECTIONS[k as SectionKey].title)].join(" · "),
    status: "draft",
    submitted_by_name: me.user.name || me.user.email,
  };
  if (open) await ucode.update("passport_change", open.guid, row);
  else await ucode.create("passport_change", { ...row, organisation_id: org.guid });
}

/** Saves values from an "Edit" form (any of the passport's fields). */
export const saveFields = (me: Me, input: unknown) => {
  const values = clean(input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {});
  return saveProposal(me, (p) => Object.assign(p.fields, values));
};

/** Saves a new version of one list (equipment, team, ...). */
export const saveSection = (me: Me, key: unknown, rows: unknown) => {
  if (!isSectionKey(key)) throw fail("invalid_section");
  // Certificates are added under My certificates, each with its file, and checked one by one.
  if (SECTIONS[key].managed) throw fail("section_managed", 409);
  const clean = cleanRows(SECTIONS[key], rows);
  return saveProposal(me, (p) => {
    p.sections[key] = clean;
  });
};

/** The manufacturer sends the batch to the moderator. */
export async function sendChange(me: Me): Promise<void> {
  const open = newest((await changeRows(makerOrg(me))).filter((r) => OPEN.includes(r.status ?? "")));
  if (!open) throw fail("nothing_to_send", 409);
  if (open.status === "sent") return;
  await ucode.update("passport_change", open.guid, { status: "sent", sent_at: new Date().toISOString(), decision_comment: "" });
}

async function sentChange(org: OrgRow): Promise<ChangeRow> {
  const row = newest((await changeRows(org.guid)).filter((r) => r.status === "sent"));
  if (!row) throw fail("nothing_to_moderate", 409);
  return row;
}

/** The moderator approves: the edits become the published passport. */
export async function approveChange(org: OrgRow, me: Me) {
  const row = await sentChange(org);
  const { fields, sections } = parseChanges(row.changes);
  const by = me.user.name || me.user.email;
  const columns = Object.fromEntries(Object.entries(fields).map(([k, v]) => [COLUMN[k as CompanyField], v]));
  // The passport first: if a later write fails, the batch is still "sent" and
  // approving again writes the same values.
  if (Object.keys(columns).length) await ucode.update("organisation", org.guid, columns);
  for (const [k, rows] of Object.entries(sections)) if (isSectionKey(k) && !SECTIONS[k].managed) await publishSection(org.guid, k, rows, by);
  await ucode.update("passport_change", row.guid, { status: "approved", decided_at: new Date().toISOString(), decided_by_name: by });
}

/** The moderator returns the batch with a comment; the manufacturer can fix and send again. */
export async function returnChange(org: OrgRow, me: Me, comment: string) {
  if (!comment) throw fail("comment_required");
  const row = await sentChange(org);
  await ucode.update("passport_change", row.guid, { status: "returned", decision_comment: comment, decided_at: new Date().toISOString(), decided_by_name: me.user.name || me.user.email });
}
