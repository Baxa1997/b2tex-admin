/**
 * GET /api/factories: the factories the signed-in user may see, as summaries, for the buyer's
 * catalog and the production map. Buyers and manufacturers get the listed factories (capacity
 * confirmed, not blocked); B2Tex staff also get the ones on basic registration. A buyer gets a
 * factory's name and export markets only after opening its passport.
 */
import { route } from "@/server/api";
import { listFactories } from "@/server/factories";

export const GET = route(["buyer", "maker", "admin"], async ({ me }) => ({ factories: await listFactories(me) }));
