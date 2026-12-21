/** The moderator's view of one manufacturer: passport, pending edits, requests, users, files and audit. */
import "server-only";
import type { ManufacturerDetails, RequestDetails } from "@/data/backend";
import { notFound } from "./api";
import { getAudit } from "./audit";
import { LOGIN_TABLE, type UserRow } from "./auth";
import { filesOfOrg } from "./files";
import { adminStatus, getMakerRow, toCompany } from "./orgs";
import { openChange } from "./passport";
import { publishedSections } from "./sections";
import { getRequest, requestsOfOrg } from "./verification";
import { ucode } from "./ucode";

export async function getManufacturer(codeOrId: string): Promise<ManufacturerDetails> {
  const org = await getMakerRow(codeOrId);
  if (!org) throw notFound();
  const [requests, change, users, published, files, audit] = await Promise.all([
    requestsOfOrg(org.guid),
    openChange(org.guid),
    ucode.list<UserRow>(LOGIN_TABLE, { organisation_id: [org.guid] }, 100),
    publishedSections(org.guid),
    filesOfOrg(org.guid),
    getAudit(org.guid),
  ]);
  const company = toCompany(org);
  return {
    company: { ...company, adminStatus: adminStatus(company, requests.some((r) => r.status === "new" || r.status === "called")) },
    sections: published.sections,
    iecaGrades: published.iecaGrades,
    // A draft is the manufacturer's own business until it is sent.
    change: change?.status === "sent" ? change : null,
    requests,
    // Only what a moderator needs: never the password hash or the invite key.
    users: users.map((u) => ({ id: u.guid, name: u.name ?? "", email: u.email ?? "", position: u.position ?? "", activated: Boolean(u.activated_at), manager: u.company_role === "admin" })),
    files,
    audit,
  };
}

/** A verification request with the company's files and audit values, which the moderator checks it against. */
export async function getRequestDetails(code: string): Promise<RequestDetails> {
  const request = await getRequest(code);
  const orgId = request.company.id;
  if (!orgId) return { request, files: [], audit: { blocks: [], values: {} } };
  const [files, audit] = await Promise.all([filesOfOrg(orgId), getAudit(orgId)]);
  return { request, files, audit };
}
