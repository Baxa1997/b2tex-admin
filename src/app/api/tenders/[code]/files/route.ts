/**
 * POST /api/tenders/{code}/files (a form with `file` and `slot`): the buyer attaches a file to its
 * tender, or a factory to its proposal, while the tender takes proposals (up to 10 MB: PDF, JPEG,
 * PNG, WebP, DOCX, XLSX; 6 files each). `slot` says what the file is: see TENDER_SLOTS and
 * PROPOSAL_SLOTS in data/tenders.ts.
 */
import { fail, route } from "@/server/api";
import { addTenderFile } from "@/server/tenders";
import { fieldOf, fileOf, readUpload } from "@/server/upload";

export const POST = route<{ code: string }>(["buyer", "maker"], async ({ req, me, params }) => {
  const form = await readUpload(req, me.user.id);
  const file = fileOf(form, "file");
  if (!file) throw fail("file_empty");
  return { ...(await addTenderFile(me, params.code, file, fieldOf(form, "slot"))) };
});
