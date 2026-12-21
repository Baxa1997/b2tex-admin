/**
 * GET /api/dashboard: the figures of the signed-in user's dashboard that its lists do not hold.
 * A manufacturer gets its own (who opened its passport, rating, certificates, moderation state);
 * B2Tex staff get the platform's. The buyer's dashboard counts from its own requests, tenders
 * and orders and has no summary.
 */
import { route } from "@/server/api";
import { adminSummary, makerSummary } from "@/server/dashboard";

export const GET = route(["maker", "admin"], async ({ me }) => ({ ...(me.role === "admin" ? await adminSummary(me) : await makerSummary(me)) }));
