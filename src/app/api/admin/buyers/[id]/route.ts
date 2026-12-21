/**
 * One buyer company, for B2Tex staff. {id} is the company's code (B-2001) or its id.
 * GET  /api/admin/buyers/{id}: the company, its application, users, opened passports, requests and wallet.
 * POST /api/admin/buyers/{id}: { action, ... }
 *   block     { reason }                  shuts the company out; the reason is for B2Tex staff
 *   unblock                               lets it back in
 *   adjust    { type, tokens, reason }    adds tokens to its wallet ("credit") or takes some back ("debit")
 *   confirm   { code }                    one of its top-ups was paid: the tokens are added
 *   cancel    { code }                    cancels one of its top-ups
 * Each answers like GET.
 */
import { fail, notFound, oneOf, route, text } from "@/server/api";
import { getBuyer, getBuyerRow, setBuyerBlocked } from "@/server/buyers";
import { adjustBalance, decideTopUp } from "@/server/tokens";

type Params = { id: string };

export const GET = route<Params>(["admin"], async ({ params }) => ({ ...(await getBuyer(params.id)) }));

export const POST = route<Params>(["admin"], async ({ params, body, me }) => {
  const org = await getBuyerRow(params.id);
  if (!org) throw notFound();
  const action = oneOf(body.action, ["block", "unblock", "adjust", "confirm", "cancel"] as const);
  if (action === "block") await setBuyerBlocked(org, true, me, text(body.reason, 300));
  else if (action === "unblock") await setBuyerBlocked(org, false, me, "");
  else if (action === "adjust") await adjustBalance(me, { ...body, org: org.code ?? "" });
  else if (action === "confirm" || action === "cancel") await decideTopUp(me, body.code, action === "confirm" ? "paid" : "cancelled", org.guid);
  else throw fail("invalid_action");
  return { ...(await getBuyer(org.guid)) };
});
