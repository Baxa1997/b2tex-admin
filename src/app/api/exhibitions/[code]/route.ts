/**
 * POST   /api/exhibitions/{code} { action }
 *   B2Tex staff      save { ...the fields of POST /api/exhibitions } | publish | unpublish | cancel | restore
 *                    decide { entry, decision: confirm | decline, standNo, note }   a manufacturer's stand
 *   a manufacturer   ask_stand { area, note } | cancel_entry | bookmark { on }
 *   a buyer          register { people, note } | cancel_entry | bookmark { on }
 * DELETE /api/exhibitions/{code} (B2Tex staff): deletes an event nobody takes part in.
 * Each answers { exhibitions }: the asker's calendar as it is now.
 */
import { fail, oneOf, route } from "@/server/api";
import { askStand, cancelEntry, changeExhibition, decideStand, listExhibitions, registerGuest, removeExhibition, saveExhibition, setExhibitionStatus } from "@/server/exhibitions";

type Params = { code: string };

export const POST = route<Params>(["maker", "buyer", "admin"], async ({ me, params, body }) => {
  const { code } = params;
  if (me.role === "admin") {
    const action = oneOf(body.action, ["save", "publish", "unpublish", "cancel", "restore", "decide"] as const);
    if (!action) throw fail("invalid_action");
    if (action === "save") await changeExhibition(me, code, body);
    else if (action === "decide") await decideStand(me, code, body);
    else await setExhibitionStatus(me, code, action);
  } else {
    // The server functions refuse the other panel's action: a buyer asks for no stand, a manufacturer is no guest.
    const action = oneOf(body.action, ["ask_stand", "register", "cancel_entry", "bookmark"] as const);
    if (!action) throw fail("invalid_action");
    if (action === "ask_stand") await askStand(me, code, body);
    else if (action === "register") await registerGuest(me, code, body);
    else if (action === "cancel_entry") await cancelEntry(me, code);
    else await saveExhibition(me, code, body.on === true);
  }
  return { exhibitions: await listExhibitions(me) };
});

export const DELETE = route<Params>(["admin"], async ({ me, params }) => {
  await removeExhibition(me, params.code);
  return { exhibitions: await listExhibitions(me) };
});
