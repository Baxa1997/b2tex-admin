/**
 * The signed-in buyer's own company (Buyer → My company).
 * GET  /api/company: the company's profile, the signed-in person and the history of the profile.
 * POST /api/company { company, person: { name, position }, reason? }: saves what differs, at once.
 *      A new company name needs a reason. Answers like GET.
 * The company is the one of the session; nothing in the body can name another.
 */
import { route } from "@/server/api";
import { getCompany, saveCompany } from "@/server/company";

export const GET = route(["buyer"], async ({ me }) => ({ ...(await getCompany(me)) }));

export const POST = route(["buyer"], async ({ me, body }) => ({ ...(await saveCompany(me, body)) }));
