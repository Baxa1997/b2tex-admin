/** GET /api/exhibitions/waiting (B2Tex staff): { count } of the stand requests that wait for a manager, for the menu badge. */
import { route } from "@/server/api";
import { standsWaiting } from "@/server/exhibitions";

export const GET = route(["admin"], async () => ({ count: await standsWaiting() }));
