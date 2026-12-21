/**
 * The signed-in manufacturer's audit.
 * GET  /api/audit: the audit standard with the company's values, its request and history.
 * POST /api/audit (a form): declares a value for one indicator, for the auditor to check.
 *   indicator   the indicator's id
 *   value       what the factory declares
 *   comment     optional note for the auditor
 *   file        optional evidence (up to 10 MB: PDF, JPEG, PNG, WebP, DOCX, XLSX)
 */
import { route } from "@/server/api";
import { declareValue } from "@/server/audit";
import { getMakerAudit } from "@/server/makerAudit";
import { fieldOf, fileOf, readUpload } from "@/server/upload";

export const GET = route(["maker"], async ({ me }) => ({ ...(await getMakerAudit(me)) }));

export const POST = route(["maker"], async ({ req, me }) => {
  const form = await readUpload(req, me.user.id);
  await declareValue(me, { indicator: fieldOf(form, "indicator"), value: fieldOf(form, "value"), comment: fieldOf(form, "comment"), file: fileOf(form, "file") });
  return { ...(await getMakerAudit(me)) };
});
