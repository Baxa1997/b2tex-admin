/**
 * GET  /api/admin/requests/{code}: one request with its phone check log and history, and the
 *      company's files and audit values.
 * POST /api/admin/requests/{code}: { action, ... }
 *   call    { result, note? }       logs a phone call
 *   stage   { stage, note? }        documents | visit | scoring; the factory sees the note
 *   decide  { decision, comment? }  verified | audited | rejected (rejection needs a comment)
 */
import { fail, oneOf, route } from "@/server/api";
import { getRequestDetails } from "@/server/manufacturers";
import { decide, logCall, setStage } from "@/server/verification";

type Params = { id: string };

export const GET = route<Params>(["admin"], async ({ params }) => ({ ...(await getRequestDetails(params.id)) }));

export const POST = route<Params>(["admin"], async ({ params, body, me }) => {
  const action = oneOf(body.action, ["call", "stage", "decide"]);
  if (action === "call") await logCall(params.id, me, body);
  else if (action === "stage") await setStage(params.id, me, body);
  else if (action === "decide") await decide(params.id, me, body);
  else throw fail("invalid_action");
  return { ...(await getRequestDetails(params.id)) };
});
