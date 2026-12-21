/**
 * GET  /api/admin/manufacturers/{code}: passport, edits on moderation, requests, users, files and audit.
 * POST /api/admin/manufacturers/{code}: { action, ... }
 *   status           { status }   one of ADMIN_STATUSES except "Checkup requested"
 *   approve-changes               publishes the passport edits sent for moderation
 *   return-changes   { comment }  returns them to the manufacturer
 *   audit-value      { indicator, declared?, confirmed?, status, comment? }  records an audit check
 *   ieca-grade       { module, grade }  grades one IECA module ("" removes the grade)
 */
import { ADMIN_STATUSES } from "@/data/backend";
import { fail, notFound, oneOf, route, text } from "@/server/api";
import { checkValue } from "@/server/audit";
import { getManufacturer } from "@/server/manufacturers";
import { getMakerRow, setAdminStatus } from "@/server/orgs";
import { approveChange, returnChange } from "@/server/passport";
import { setIecaGrade } from "@/server/sections";

type Params = { id: string };

export const GET = route<Params>(["admin"], async ({ params }) => ({ ...(await getManufacturer(params.id)) }));

export const POST = route<Params>(["admin"], async ({ params, body, me }) => {
  const org = await getMakerRow(params.id);
  if (!org) throw notFound();
  const action = oneOf(body.action, ["status", "approve-changes", "return-changes", "audit-value", "ieca-grade"]);
  if (action === "status") {
    const status = oneOf(body.status, ADMIN_STATUSES);
    if (!status) throw fail("invalid_status");
    await setAdminStatus(org, status);
  } else if (action === "approve-changes") await approveChange(org, me);
  else if (action === "return-changes") await returnChange(org, me, text(body.comment, 1000));
  else if (action === "audit-value") await checkValue(org.guid, me, body);
  else if (action === "ieca-grade") await setIecaGrade(org.guid, me.user.name || me.user.email, body.module, body.grade);
  else throw fail("invalid_action");
  return { ...(await getManufacturer(org.guid)) };
});
