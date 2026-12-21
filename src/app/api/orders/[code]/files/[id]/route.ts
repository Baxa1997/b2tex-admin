/**
 * GET    /api/orders/{code}/files/{id}: a file of the order, for those who may see it: a shared
 *        document for both sides and B2Tex, a stage's file for the buyer once the stage is closed.
 *        ?download=1 forces a download.
 * DELETE /api/orders/{code}/files/{id}: the side that attached it takes it back: a stage's file
 *        while the stage is open, a shared document while the order runs.
 */
import { rawRoute, route } from "@/server/api";
import { downloadResponse } from "@/server/files";
import { openOrderFile, removeOrderFile } from "@/server/orders";

type Params = { code: string; id: string };

export const GET = rawRoute<Params>(["buyer", "maker", "admin"], async ({ req, me, params }) =>
  downloadResponse(await openOrderFile(me, params.code, params.id), new URL(req.url).searchParams.has("download"))
);

export const DELETE = route<Params>(["buyer", "maker"], async ({ me, params }) => ({ ...(await removeOrderFile(me, params.code, params.id)) }));
