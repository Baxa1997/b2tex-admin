/**
 * One request.
 * GET  /api/requests/{code}: the request with its chat and files. Reading marks it as read
 *      for the asker's side.
 * POST /api/requests/{code}: { action, ... }
 *   message  { text }                              either side writes in the chat
 *   offer    { price, leadTime, payment?, note? }  the factory sends its terms (again: replaces them)
 *   decline  { reason }                            the factory declines; the request is closed
 *   order          { quantity, unitPrice, leadDays }  the buyer places an order on the offer (again: replaces it)
 *   order_withdraw                                    the buyer takes it back
 *   order_confirm  { quantity, unitPrice, leadDays }  the factory confirms the numbers it saw; an order starts
 */
import { fail, oneOf, route } from "@/server/api";
import { confirmOrder, declineRequest, getRequest, placeOrder, postMessage, sendOffer, withdrawOrder } from "@/server/requests";

type Params = { code: string };

export const GET = route<Params>(["buyer", "maker", "admin"], async ({ me, params }) => ({ ...(await getRequest(me, params.code)) }));

export const POST = route<Params>(["buyer", "maker"], async ({ me, params, body }) => {
  const action = oneOf(body.action, ["message", "offer", "decline", "order", "order_withdraw", "order_confirm"] as const);
  if (action === "message") return { ...(await postMessage(me, params.code, body.text)) };
  if (action === "offer") return { ...(await sendOffer(me, params.code, body)) };
  if (action === "decline") return { ...(await declineRequest(me, params.code, body)) };
  if (action === "order") return { ...(await placeOrder(me, params.code, body)) };
  if (action === "order_withdraw") return { ...(await withdrawOrder(me, params.code)) };
  if (action === "order_confirm") return { ...(await confirmOrder(me, params.code, body)) };
  throw fail("invalid_action");
});
