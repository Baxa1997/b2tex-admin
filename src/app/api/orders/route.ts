/**
 * Orders.
 * GET  /api/orders: the asker's orders with their lots. A buyer company and a factory get their
 *      own, B2Tex staff all of them.
 * POST /api/orders { tender }: starts the order of an awarded tender, for the tender's buyer, its
 *      winner or B2Tex staff. Choosing a winner does this by itself; the call is there for a tender
 *      whose order was not started then. Answers like GET /api/orders/{code}.
 */
import { route } from "@/server/api";
import { listOrders, startOrder } from "@/server/orders";

export const GET = route(["buyer", "maker", "admin"], async ({ me }) => ({ orders: await listOrders(me) }));

export const POST = route(["buyer", "maker", "admin"], async ({ me, body }) => ({ ...(await startOrder(me, body)) }));
