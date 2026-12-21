/**
 * POST   /api/certificates/{code}
 *   a form (manufacturer): changes a draft or a returned certificate; the same fields as
 *   POST /api/certificates, and a new `file` replaces the one it had.
 *   JSON { action }:
 *     manufacturer  send | take_back
 *     B2Tex staff   confirm { sentAt } | return { note } | withdraw { note }
 * DELETE /api/certificates/{code} (manufacturer): removes it; a confirmed one leaves the passport.
 * Each answers { certificates }: the asker's list as it is now.
 */
import { fail, oneOf, route } from "@/server/api";
import { changeCertificate, decideCertificate, listCertificates, removeCertificate, sendCertificate, takeBackCertificate } from "@/server/certificates";
import { readUpload } from "@/server/upload";

type Params = { code: string };

export const POST = route<Params>(["maker", "admin"], async ({ req, me, params, body }) => {
  if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    if (me.role !== "maker") throw fail("forbidden", 403);
    await changeCertificate(me, params.code, await readUpload(req, me.user.id));
  } else if (me.role === "admin") {
    const action = oneOf(body.action, ["confirm", "return", "withdraw"] as const);
    if (!action) throw fail("invalid_action");
    await decideCertificate(me, params.code, action, body);
  } else {
    const action = oneOf(body.action, ["send", "take_back"] as const);
    if (!action) throw fail("invalid_action");
    await (action === "send" ? sendCertificate(me, params.code) : takeBackCertificate(me, params.code));
  }
  return { certificates: await listCertificates(me) };
});

export const DELETE = route<Params>(["maker"], async ({ me, params }) => {
  await removeCertificate(me, params.code);
  return { certificates: await listCertificates(me) };
});
