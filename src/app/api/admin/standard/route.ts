/**
 * The B2Tex audit standard (Admin → Settings → Audit standard).
 * GET  /api/admin/standard: blocks with their indicators.
 * POST /api/admin/standard: { action }
 *   save    { type: "Block" | "Indicator", id?, block?, name, ... }  creates or changes one
 *   delete  { id }  an indicator with every company's value for it, or a block with its indicators
 */
import { after } from "next/server";
import { fail, oneOf, route } from "@/server/api";
import { deleteStandardNode, getStandard, refreshAllRatings, saveStandardNode } from "@/server/audit";

export const GET = route(["admin"], async () => ({ blocks: await getStandard() }));

export const POST = route(["admin"], async ({ body }) => {
  const action = oneOf(body.action, ["save", "delete"] as const);
  if (action === "save") await saveStandardNode(body);
  else if (action === "delete") await deleteStandardNode(body.id);
  else throw fail("invalid_action");
  // Every company's trust rating depends on the standard. Counting them again
  // takes a while, so it runs after the answer is sent.
  after(() => refreshAllRatings().catch((e) => console.error("[audit] ratings could not be counted again:", e instanceof Error ? e.message : e)));
  return { blocks: await getStandard() };
});
