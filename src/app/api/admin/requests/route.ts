/** GET /api/admin/requests: verification requests waiting for a decision, newest first. */
import { route } from "@/server/api";
import { listOpenRequests } from "@/server/verification";

export const GET = route(["admin"], async () => ({ requests: await listOpenRequests() }));
