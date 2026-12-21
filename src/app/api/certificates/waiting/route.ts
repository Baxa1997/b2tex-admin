/**
 * GET /api/certificates/waiting: { count } for the menu badge. For B2Tex staff the certificates
 * that wait for a check; for a manufacturer its own that were returned, have expired or soon will.
 */
import { route } from "@/server/api";
import { certificatesWaiting } from "@/server/certificates";

export const GET = route(["maker", "admin"], async ({ me }) => ({ count: await certificatesWaiting(me) }));
