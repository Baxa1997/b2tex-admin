/**
 * GET /api/certificates/{code}/file: the certificate's file, for the people of the factory it
 * belongs to and B2Tex staff. Buyers never get it. ?download=1 forces a download.
 */
import { rawRoute } from "@/server/api";
import { openCertificateFile } from "@/server/certificates";
import { downloadResponse } from "@/server/files";

export const GET = rawRoute<{ code: string }>(["maker", "admin"], async ({ req, me, params }) => {
  const res = downloadResponse(await openCertificateFile(me, params.code), new URL(req.url).searchParams.has("download"));
  // The factory can replace the file under the same address: the browser must not keep the old one.
  res.headers.set("Cache-Control", "private, no-store");
  return res;
});
