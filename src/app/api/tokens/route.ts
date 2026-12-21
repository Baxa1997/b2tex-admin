/**
 * The wallet of the signed-in user's company (manufacturers and buyers).
 * GET  /api/tokens: { wallet: { balance, entries, topUps } }
 * POST /api/tokens:
 *   { action: "topup", tokens }   asks for one of the packs (data/tokens.ts); B2Tex adds the
 *                                 tokens once it has the payment
 *   { action: "cancel", code }    withdraws the company's own request while it waits
 * Both answer with the wallet.
 *
 * Tokens are spent by the actions that cost them (POST /api/factories/{code}), never here.
 */
import { fail, oneOf, route } from "@/server/api";
import { cancelTopUp, getWallet, requestTopUp } from "@/server/tokens";

export const GET = route(["maker", "buyer"], async ({ me }) => ({ wallet: await getWallet(me) }));

export const POST = route(["maker", "buyer"], async ({ me, body }) => {
  const action = oneOf(body.action, ["topup", "cancel"] as const);
  if (!action) throw fail("invalid_action");
  return { wallet: action === "topup" ? await requestTopUp(me, body.tokens) : await cancelTopUp(me, body.code) };
});
