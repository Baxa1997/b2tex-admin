/**
 * One factory, for a buyer.
 * GET  /api/factories/{code}: the summary, and the full published passport once the buyer's
 *      company has opened it.
 * POST /api/factories/{code}: { action: "unlock" } opens the passport for the buyer's company.
 */
import { fail, oneOf, route } from "@/server/api";
import { getFactory, unlockFactory } from "@/server/factories";

type Params = { code: string };

export const GET = route<Params>(["buyer"], async ({ me, params }) => ({ ...(await getFactory(me, params.code)) }));

export const POST = route<Params>(["buyer"], async ({ me, params, body }) => {
  if (!oneOf(body.action, ["unlock"] as const)) throw fail("invalid_action");
  return { ...(await unlockFactory(me, params.code)) };
});
