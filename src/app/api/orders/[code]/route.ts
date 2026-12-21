/**
 * One order.
 * GET  /api/orders/{code}: the order with its lots, the files the asker may see and its history.
 * POST /api/orders/{code} { action: "cancel", reason }: B2Tex staff cancel an order that is not
 *      finished; both sides read the reason. Answers like GET.
 * POST /api/orders/{code} { action: "rate", stars, comment }: the buyer rates a completed order,
 *      1 to 5, once; a comment is required from 3 stars down. Answers like GET.
 */
import { fail, route } from "@/server/api";
import { cancelOrder, getOrder, rateOrder } from "@/server/orders";

type Params = { code: string };

export const GET = route<Params>(["buyer", "maker", "admin"], async ({ me, params }) => ({ ...(await getOrder(me, params.code)) }));

export const POST = route<Params>(["buyer", "admin"], async ({ me, params, body }) => {
  if (body.action === "cancel") return { ...(await cancelOrder(me, params.code, body)) };
  if (body.action === "rate") return { ...(await rateOrder(me, params.code, body)) };
  throw fail("invalid_action");
});
