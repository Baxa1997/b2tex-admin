/**
 * GET    /api/tenders/{code}/files/{id}: a file of the tender or of a proposal, for those who may
 *        see it (see openTenderFile in server/tenders.ts). ?download=1 forces a download.
 * DELETE /api/tenders/{code}/files/{id}: the side that attached it takes it back, while the tender
 *        takes proposals.
 */
import { rawRoute, route } from "@/server/api";
import { downloadResponse } from "@/server/files";
import { openTenderFile, removeTenderFile } from "@/server/tenders";

type Params = { code: string; id: string };

export const GET = rawRoute<Params>(["buyer", "maker", "admin"], async ({ req, me, params }) =>
  downloadResponse(await openTenderFile(me, params.code, params.id), new URL(req.url).searchParams.has("download"))
);

export const DELETE = route<Params>(["buyer", "maker"], async ({ me, params }) => ({ ...(await removeTenderFile(me, params.code, params.id)) }));
