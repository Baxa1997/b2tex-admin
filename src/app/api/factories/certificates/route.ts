/**
 * GET /api/factories/certificates (buyer): the Certificate base. The listed factories that hold
 * a valid certificate, and how many hold each kind. For a factory the buyer's company has not
 * opened, the answer holds no name and no number, issuer or last day of its certificates.
 */
import { route } from "@/server/api";
import { certificateBase } from "@/server/factories";

export const GET = route(["buyer"], async ({ me }) => ({ ...(await certificateBase(me)) }));
