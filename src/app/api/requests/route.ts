/**
 * Requests between a buyer and a factory.
 * GET  /api/requests: the asker's requests. A buyer company gets the ones it sent, a factory the
 *      ones sent to it, B2Tex staff all of them.
 * POST /api/requests: a buyer sends one.
 *   { factory, spec: { product, ... }, incoterms, payment, source? }
 *   The factory must be one whose passport the buyer's company has opened.
 */
import { route } from "@/server/api";
import { createRequest, listRequests } from "@/server/requests";

export const GET = route(["buyer", "maker", "admin"], async ({ me }) => ({ requests: await listRequests(me) }));

export const POST = route(["buyer"], async ({ me, body }) => ({ ...(await createRequest(me, body)) }));
