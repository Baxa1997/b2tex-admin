/**
 * The specification templates tenders are made from, for B2Tex staff (Settings → Tender TZ templates).
 * GET  /api/admin/templates: every template, shown to buyers or hidden.
 * POST /api/admin/templates { path, lang, sizes, type, copyFrom? }: a new template, empty or with the
 *      sections of another one. It starts hidden. Answers every template and the new one's `key`.
 */
import { route } from "@/server/api";
import { adminTemplates, createTemplate } from "@/server/templates";

export const GET = route(["admin"], async () => ({ templates: await adminTemplates() }));

export const POST = route(["admin"], async ({ me, body }) => ({ ...(await createTemplate(me, body)) }));
