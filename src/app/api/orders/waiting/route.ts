/**
 * GET /api/orders/waiting: how many things wait for the asker on its orders, for the menu badge.
 * A buyer: confirmed reports it has not approved, and discrepancies the factory has answered.
 * A factory: lots whose order it has not confirmed, and discrepancies it has not answered.
 * A buyer also: completed orders it has not rated. B2Tex staff: discrepancies they have not written on.
 */
import { route } from "@/server/api";
import { ordersWaiting } from "@/server/orders";

export const GET = route(["buyer", "maker", "admin"], async ({ me }) => ({ count: await ordersWaiting(me) }));
