/** GET /api/admin/waitlist/waiting: how many applications wait for a decision, for the staff's menu badge. */
import { route } from "@/server/api";
import { applicationsWaiting } from "@/server/waitlist";

export const GET = route(["admin"], async () => ({ count: await applicationsWaiting() }));
