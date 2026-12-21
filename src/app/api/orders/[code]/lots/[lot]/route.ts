/**
 * One lot of an order.
 * GET  /api/orders/{code}/lots/{lot}: the lot with the report of each of its 11 stages, as the
 *      asker may see them (see server/orders.ts).
 * POST /api/orders/{code}/lots/{lot}: { action, ... }
 *   the factory, on the stage the lot is at:
 *     report       { stage, data, note }                 saves the stage's report (STAGE_FIELDS in data/orders.ts)
 *     close        { stage }                             confirms the report and closes the stage
 *     plan         { stage, date, reason }               moves the planned end of an open stage
 *     edit         { name, article, colours }            while the lot is at the contract stage
 *     split        { quantity, name?, article?, colours? }  moves pieces into a new lot, at the contract stage
 *     lay_add      { date, batch, colour, width, length, layers, fabricKg, sizes: [[size, pieces]], waste }
 *     lay_bundles  { lay, per, masters: { size: name } } splits a lay into bundles
 *     lay_confirm  { lay }                               confirms a lay: the buyer sees it
 *     lay_remove   { lay }                               removes a lay that is not confirmed
 *     answer       { stage, text }                       answers the buyer's discrepancy
 *   the buyer, on a confirmed report:
 *     approve      { stage }                             approves it; settles its discrepancy
 *     discrepancy  { stage, text }                       says what does not match
 *   B2Tex staff:
 *     verify       { stage }                             marks a confirmed report as checked on site
 *     mediate      { stage, text }                       writes to both sides on an open discrepancy
 *     settle       { stage, text }                       settles an open discrepancy with a decision
 *     plan         { stage, date, reason }               moves the planned end of an open stage, as the factory can
 *   Each answers like GET.
 */
import { fail, oneOf, route } from "@/server/api";
import { addLay, answerDiscrepancy, approveReport, changePlan, closeStage, confirmLay, editLot, formBundles, getLot, mediateDiscrepancy, raiseDiscrepancy, removeLay, saveReport, settleDiscrepancy, splitLot, verifyReport } from "@/server/orders";

type Params = { code: string; lot: string };

const ACTIONS = {
  report: saveReport,
  close: closeStage,
  plan: changePlan,
  edit: editLot,
  split: splitLot,
  lay_add: addLay,
  lay_bundles: formBundles,
  lay_confirm: confirmLay,
  lay_remove: removeLay,
  answer: answerDiscrepancy,
  approve: approveReport,
  discrepancy: raiseDiscrepancy,
  verify: verifyReport,
  mediate: mediateDiscrepancy,
  settle: settleDiscrepancy,
};

export const GET = route<Params>(["buyer", "maker", "admin"], async ({ me, params }) => ({ ...(await getLot(me, params.code, params.lot)) }));

export const POST = route<Params>(["buyer", "maker", "admin"], async ({ me, params, body }) => {
  const action = oneOf(body.action, Object.keys(ACTIONS) as (keyof typeof ACTIONS)[]);
  if (!action) throw fail("invalid_action");
  return { ...(await ACTIONS[action](me, params.code, params.lot, body)) };
});
