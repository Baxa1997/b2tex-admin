/**
 * GET /api/tenders/templates: the specification templates a buyer can make a tender from, one per
 * product category: the ones B2Tex staff show to buyers. Each carries its `version`; the form sends
 * it back with the tender (`templateVersion`).
 */
import { route } from "@/server/api";
import { shownTemplates } from "@/server/templates";

export const GET = route(["buyer"], async () => ({ templates: await shownTemplates() }));
