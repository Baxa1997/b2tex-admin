/**
 * GET    /api/files/{id}: the file itself, for B2Tex staff, the people of the company it
 *        belongs to, and (a published photo only) a buyer company that has opened the factory's
 *        passport. ?thumb=1 gives a photo's small preview, ?download=1 forces a download.
 * DELETE /api/files/{id}: removes it (a company cannot remove a verified document or audit evidence).
 */
import { rawRoute, route } from "@/server/api";
import { downloadResponse, openFile, removeFile } from "@/server/files";

type Params = { id: string };

export const GET = rawRoute<Params>(["maker", "admin", "buyer"], async ({ req, me, params }) => {
  const query = new URL(req.url).searchParams;
  return downloadResponse(await openFile(me, params.id, query.has("thumb")), query.has("download"));
});

export const DELETE = route<Params>(["maker", "admin"], async ({ me, params }) => {
  await removeFile(me, params.id);
  return {};
});
