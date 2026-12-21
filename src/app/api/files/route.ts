/**
 * POST /api/files (a form with a file): adds a document or a photo to a company.
 *   kind      photo | document
 *   file      the file (up to 10 MB; photos: JPEG, PNG, WebP; documents: also PDF, DOCX, XLSX)
 *   docType   documents: registration | authority | equipment | certificate | other
 *   title     optional name or caption
 *   org       B2Tex staff only: the company's code or id. A file added by staff needs no moderation.
 * A manufacturer adds files to its own company; they wait for a moderator.
 * Evidence for an audit indicator is sent with the value: POST /api/audit.
 */
import { fail, notFound, oneOf, route } from "@/server/api";
import { addFile } from "@/server/files";
import { getMakerRow } from "@/server/orgs";
import { fieldOf, fileOf, readUpload } from "@/server/upload";

export const POST = route(["maker", "admin"], async ({ req, me }) => {
  const form = await readUpload(req, me.user.id);
  const kind = oneOf(fieldOf(form, "kind"), ["photo", "document"] as const);
  if (!kind) throw fail("invalid_kind");
  const file = fileOf(form, "file");
  if (!file) throw fail("file_empty");

  let orgId: string;
  if (me.role === "admin") {
    const org = await getMakerRow(fieldOf(form, "org"));
    if (!org) throw notFound();
    orgId = org.guid;
  } else {
    if (!me.org || me.org.kind !== "maker") throw fail("forbidden", 403);
    orgId = me.org.id;
  }
  return { file: await addFile(orgId, me, { kind, docType: fieldOf(form, "docType"), title: fieldOf(form, "title"), file }, me.role === "admin") };
});
