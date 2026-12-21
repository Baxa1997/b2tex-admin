/**
 * One tender.
 * GET  /api/tenders/{code}: the tender with its specification, terms and files, and what the
 *      asker may see of its proposals (see server/tenders.ts).
 * POST /api/tenders/{code}: { action, ... }
 *   a factory:
 *     propose      { price, bulkLeadDays, moq?, sampleLeadDays?, capacity?, incoterms, payment,
 *                    validUntil?, compliance, comment? }   sends its proposal, or changes it
 *     withdraw                                             takes it back
 *     sample_sent  { note? }                               says the sample it was asked for is on its way
 *   the buyer, once the deadline has passed:
 *     shortlist    { proposal }                            asks that factory for a sample
 *     reject       { proposal, reason }                    rejects it; the factory reads the reason
 *     award        { proposal }                            picks the winner
 *   the buyer or B2Tex staff:
 *     close        { reason }                              closes the tender without a winner
 *   Each answers like GET.
 */
import { fail, oneOf, route } from "@/server/api";
import { closeTender, decideProposal, getTender, markSampleSent, sendProposal, withdrawProposal } from "@/server/tenders";

type Params = { code: string };

export const GET = route<Params>(["buyer", "maker", "admin"], async ({ me, params }) => ({ ...(await getTender(me, params.code)) }));

export const POST = route<Params>(["buyer", "maker", "admin"], async ({ me, params, body }) => {
  const action = oneOf(body.action, ["propose", "withdraw", "sample_sent", "shortlist", "reject", "award", "close"] as const);
  if (action === "propose") return { ...(await sendProposal(me, params.code, body)) };
  if (action === "withdraw") return { ...(await withdrawProposal(me, params.code)) };
  if (action === "sample_sent") return { ...(await markSampleSent(me, params.code, body)) };
  if (action === "shortlist" || action === "reject" || action === "award") return { ...(await decideProposal(me, params.code, action, body)) };
  if (action === "close") return { ...(await closeTender(me, params.code, body)) };
  throw fail("invalid_action");
});
