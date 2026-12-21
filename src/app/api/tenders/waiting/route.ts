/**
 * GET /api/tenders/waiting: how many tenders wait for the asker, for the menu badge.
 * A buyer: tenders past their deadline with proposals to decide on. A factory: tenders it may
 * still answer and has not, and samples it was asked for and has not sent. B2Tex staff: none.
 */
import { route } from "@/server/api";
import { tendersWaiting } from "@/server/tenders";

export const GET = route(["buyer", "maker", "admin"], async ({ me }) => ({ count: await tendersWaiting(me) }));
