/**
 * POST /api/orders/{code}/files (a form with `file`, and `lot` and `stage` for a stage's file):
 * with a lot and a stage, the factory attaches a photo or document to the stage that lot is at
 * (12 a stage); without, either side attaches a shared document of the order (10 a side).
 * Up to 10 MB: PDF, JPEG, PNG, WebP, DOCX, XLSX. Answers like GET of the lot, or of the order.
 */
import { fail, route } from "@/server/api";
import { addOrderFile } from "@/server/orders";
import { fieldOf, fileOf, readUpload } from "@/server/upload";

export const POST = route<{ code: string }>(["buyer", "maker"], async ({ req, me, params }) => {
  const form = await readUpload(req, me.user.id);
  const file = fileOf(form, "file");
  if (!file) throw fail("file_empty");
  return { ...(await addOrderFile(me, params.code, file, fieldOf(form, "lot"), fieldOf(form, "stage"))) };
});
