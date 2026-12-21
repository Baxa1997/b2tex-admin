/**
 * GET  /api/certificates: a manufacturer's own certificates; for B2Tex staff every certificate
 *      a factory has sent to moderation (drafts stay with the factory).
 * POST /api/certificates (a form, manufacturer): adds a certificate.
 *   name         the kind ("GOTS", "amfori BSCI", ...) or a typed name
 *   number, issuer, site, registryUrl
 *   issuedOn, expiresOn   days as YYYY-MM-DD; no expiresOn = no end date
 *   file         PDF, JPEG, PNG or WebP, up to 10 MB
 *   send         "1" sends it to a moderator at once (needs number, issuer and file); otherwise it is a draft
 * Both answer { certificates }; POST also { code } of the new one.
 */
import { route } from "@/server/api";
import { addCertificate, listCertificates } from "@/server/certificates";
import { readUpload } from "@/server/upload";

export const GET = route(["maker", "admin"], async ({ me }) => ({ certificates: await listCertificates(me) }));

export const POST = route(["maker"], async ({ req, me }) => {
  const code = await addCertificate(me, await readUpload(req, me.user.id));
  return { code, certificates: await listCertificates(me) };
});
