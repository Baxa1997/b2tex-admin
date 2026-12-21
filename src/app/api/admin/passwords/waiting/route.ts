/** GET /api/admin/passwords/waiting: how many people wait for a password link, for the staff's menu badge. */
import { route } from "@/server/api";
import { resetRequestCount } from "@/server/passwords";

export const GET = route(["admin"], async () => ({ count: await resetRequestCount() }));
