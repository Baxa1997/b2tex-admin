/**
 * Tokens, for B2Tex staff.
 * GET  /api/admin/tokens: { wallets, entries, topUps }: every company's wallet, the whole ledger
 *      and every top-up request.
 * POST /api/admin/tokens:
 *   { action: "adjust", org: "<company code>", type: "credit" | "debit", tokens, reason }
 *   { action: "confirm", code }   the top-up was paid: its tokens are added to the wallet
 *   { action: "cancel", code }    the top-up is cancelled
 * Each answers like GET.
 */
import { fail, oneOf, route } from "@/server/api";
import { adjustBalance, adminTokens, decideTopUp } from "@/server/tokens";

export const GET = route(["admin"], async () => ({ ...(await adminTokens()) }));

export const POST = route(["admin"], async ({ me, body }) => {
  const action = oneOf(body.action, ["adjust", "confirm", "cancel"] as const);
  if (!action) throw fail("invalid_action");
  if (action === "adjust") await adjustBalance(me, body);
  else await decideTopUp(me, body.code, action === "confirm" ? "paid" : "cancelled");
  return { ...(await adminTokens()) };
});
