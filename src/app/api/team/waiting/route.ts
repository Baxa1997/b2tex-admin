/**
 * GET /api/team/waiting: how many colleagues of the asker's company wait for a password link.
 * For the menu badge of Users & roles; 0 for someone who is not an administrator of the company.
 */
import { route } from "@/server/api";
import { teamWaiting } from "@/server/team";

export const GET = route(["maker", "buyer"], async ({ me }) => ({ count: await teamWaiting(me) }));
