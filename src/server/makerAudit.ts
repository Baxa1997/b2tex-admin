/** What a manufacturer sees on "Audit": the standard with its values, its request and the evidence it sent. */
import "server-only";
import type { MakerAudit } from "@/data/backend";
import type { Me } from "@/data/types";
import { fail, notFound } from "./api";
import { getAudit } from "./audit";
import { filesOfOrg } from "./files";
import { getOrg, toCompany } from "./orgs";
import { canApplyFor, requestOfOrg } from "./verification";

export async function getMakerAudit(me: Me): Promise<MakerAudit> {
  if (!me.org || me.org.kind !== "maker") throw fail("forbidden", 403);
  const [org, audit, request, files] = await Promise.all([getOrg(me.org.id), getAudit(me.org.id), requestOfOrg(me.org.id), filesOfOrg(me.org.id)]);
  if (!org) throw notFound();
  const company = toCompany(org);
  const open = request?.status === "new" || request?.status === "called";
  return { company, audit, request, canApplyFor: canApplyFor(company.makerStatus, open), files: files.filter((f) => f.kind === "evidence") };
}
