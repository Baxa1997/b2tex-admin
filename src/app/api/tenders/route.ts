/**
 * Tenders.
 * GET  /api/tenders: the asker's tenders. A buyer company gets its own, a factory the ones that
 *      still take proposals and the ones it answered, B2Tex staff all of them.
 * POST /api/tenders: a buyer publishes one.
 *   { template, values, checks, extra, quantity, targetPrice?, deadline, incoterms, country, place,
 *     mapUrl, standards, certificate, payment: { kind, days?, text? }, sampleSend, sampleAddress,
 *     sampleMeet, sampleDeadline?, sampleTypes, role }   (see NewTender in data/tenders.ts)
 *   Answers like GET /api/tenders/{code}.
 */
import { route } from "@/server/api";
import { createTender, listTenders } from "@/server/tenders";

export const GET = route(["buyer", "maker", "admin"], async ({ me }) => ({ tenders: await listTenders(me) }));

export const POST = route(["buyer"], async ({ me, body }) => ({ ...(await createTender(me, body)) }));
