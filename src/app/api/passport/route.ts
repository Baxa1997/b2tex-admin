/**
 * The signed-in manufacturer's own passport.
 * GET  /api/passport: published passport, edits in progress, verification state, files, audit.
 * PUT  /api/passport: saves an edit as a draft; nothing is published until a moderator approves.
 *   { fields: { <field>: value, ... } }   passport fields (see COMPANY_FIELDS)
 *   { section, rows: [...] }              a whole list (see SECTIONS)
 * POST /api/passport: { action }
 *   send   sends the draft to the moderator
 *   apply  { ask, address, sewingLines?, note? }  applies for verification or audit
 */
import { fail, oneOf, route } from "@/server/api";
import { getPassport, saveFields, saveSection, sendChange } from "@/server/passport";
import { applyForVerification } from "@/server/verification";

export const GET = route(["maker"], async ({ me }) => ({ ...(await getPassport(me)) }));

export const PUT = route(["maker"], async ({ me, body }) => {
  if ("section" in body) await saveSection(me, body.section, body.rows);
  else if ("fields" in body) await saveFields(me, body.fields);
  else throw fail("invalid_body");
  return { ...(await getPassport(me)) };
});

export const POST = route(["maker"], async ({ me, body }) => {
  const action = oneOf(body.action, ["send", "apply"]);
  if (action === "send") await sendChange(me);
  else if (action === "apply") await applyForVerification(me, body);
  else throw fail("invalid_action");
  return { ...(await getPassport(me)) };
});
