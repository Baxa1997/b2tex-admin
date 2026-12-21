/**
 * One specification template, for B2Tex staff.
 * POST   /api/admin/templates/{key} { version, template: { path, lang, sizes, type, sec, shown } }:
 *        saves the template as a whole. `version` is the one the editor loaded; when somebody else
 *        has saved since, nothing is written (`template_changed`).
 * DELETE /api/admin/templates/{key}: deletes it. Tenders made from it keep their specification.
 *        The last template stays (`last_template`).
 * Each answers every template as it is afterwards.
 */
import { route } from "@/server/api";
import { removeTemplate, saveTemplate } from "@/server/templates";

type Params = { key: string };

export const POST = route<Params>(["admin"], async ({ me, params, body }) => ({ templates: await saveTemplate(me, params.key, body) }));

export const DELETE = route<Params>(["admin"], async ({ params }) => ({ templates: await removeTemplate(params.key) }));
