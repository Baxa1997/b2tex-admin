/** GET /api/admin/waitlist: applications from the landing page, newest first. */
import { route } from "@/server/api";
import { listApplications } from "@/server/waitlist";

export const GET = route(["admin"], async () => ({ applications: await listApplications() }));
