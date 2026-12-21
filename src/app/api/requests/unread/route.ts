/**
 * GET /api/requests/unread: how many requests wait for the asker, for the menu badge.
 * A buyer or a factory: requests with messages they have not read. B2Tex staff: requests not
 * answered yet.
 */
import { route } from "@/server/api";
import { waitingCount } from "@/server/requests";

export const GET = route(["buyer", "maker", "admin"], async ({ me }) => ({ count: await waitingCount(me) }));
