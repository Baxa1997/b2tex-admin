/**
 * GET    /api/requests/{code}/files/{id}: a file of the request, for its two sides and B2Tex
 *        staff. ?download=1 forces a download.
 * DELETE /api/requests/{code}/files/{id}: the side that attached it takes it back.
 */
import { rawRoute, route } from "@/server/api";
import { downloadResponse } from "@/server/files";
import { openRequestFile, removeRequestFile } from "@/server/requests";

type Params = { code: string; id: string };

export const GET = rawRoute<Params>(["buyer", "maker", "admin"], async ({ req, me, params }) =>
  downloadResponse(await openRequestFile(me, params.code, params.id), new URL(req.url).searchParams.has("download"))
);

export const DELETE = route<Params>(["buyer", "maker"], async ({ me, params }) => ({ ...(await removeRequestFile(me, params.code, params.id)) }));
