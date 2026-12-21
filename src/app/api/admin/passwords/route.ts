/**
 * GET /api/admin/passwords: everyone who asked for a new password on the sign-in page and still
 * waits for a link, the longest wait first. For B2Tex staff.
 */
import { route } from "@/server/api";
import { resetRequests } from "@/server/passwords";

export const GET = route(["admin"], async () => ({ requests: await resetRequests() }));
