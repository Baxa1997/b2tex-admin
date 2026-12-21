/**
 * GET  /api/exhibitions: the calendar, by start day. For a manufacturer or a buyer the published
 *      events (a cancelled one stays, marked) with their own company's stand request or guest
 *      registration, and numbers only about everyone else: stands left, manufacturers taking
 *      part. For B2Tex staff every event with all its entries and whose they are.
 * POST /api/exhibitions (B2Tex staff): adds an event, as a draft.
 *   name, kind, direction, country, city, venue, organiser, url
 *   startsOn, endsOn   days as YYYY-MM-DD
 *   partner            true: stands and guest registration go through B2Tex
 *   stands             how many stands B2Tex can give out
 *   about              { en?, ru?, uz? }
 *   programme          [ { day, time, title, speaker } ]
 * Both answer { exhibitions }; POST also { code } of the new one.
 */
import { route } from "@/server/api";
import { addExhibition, listExhibitions } from "@/server/exhibitions";

export const GET = route(["maker", "buyer", "admin"], async ({ me }) => ({ exhibitions: await listExhibitions(me) }));

export const POST = route(["admin"], async ({ me, body }) => {
  const code = await addExhibition(me, body);
  return { code, exhibitions: await listExhibitions(me) };
});
