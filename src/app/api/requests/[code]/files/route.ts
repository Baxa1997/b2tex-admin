/**
 * POST /api/requests/{code}/files (a form with a file): either side attaches a file to the
 * request (up to 10 MB: PDF, JPEG, PNG, WebP, DOCX, XLSX; 5 files a side).
 */
import { fail, route } from "@/server/api";
import { addRequestFile } from "@/server/requests";
import { fileOf, readUpload } from "@/server/upload";

export const POST = route<{ code: string }>(["buyer", "maker"], async ({ req, me, params }) => {
  const file = fileOf(await readUpload(req, me.user.id), "file");
  if (!file) throw fail("file_empty");
  return { ...(await addRequestFile(me, params.code, file)) };
});
