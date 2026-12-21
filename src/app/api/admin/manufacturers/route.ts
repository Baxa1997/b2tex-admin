/** GET /api/admin/manufacturers: every manufacturer with the moderator's status. */
import { route } from "@/server/api";
import { listManufacturers } from "@/server/orgs";

export const GET = route(["admin"], async () => ({ manufacturers: await listManufacturers() }));
