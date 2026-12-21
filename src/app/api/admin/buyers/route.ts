/** GET /api/admin/buyers: every buyer company, with what it has done so far (opened passports, requests, tokens). */
import { route } from "@/server/api";
import { listBuyers } from "@/server/buyers";

export const GET = route(["admin"], async () => ({ buyers: await listBuyers() }));
