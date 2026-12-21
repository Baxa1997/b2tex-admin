/**
 * Invite links, for people who are not signed in yet.
 * GET  /api/invite?token=...          who the link is for (name, email, company), and whether it
 *                                      sets a new password for a person who already had one (`reset`)
 * POST /api/invite { token, password } sets the password, uses up the link and signs the person in
 */
import { answerError, fail, readBody } from "@/server/api";
import { panelOf } from "@/server/auth";
import { allow, clientIp, json, sameOrigin } from "@/server/http";
import { PASSWORD_MIN, acceptInvite, readInvite } from "@/server/invite";
import { createSession } from "@/server/session";

const WINDOW = 10 * 60_000;

export async function GET(req: Request) {
  try {
    if (!allow(`invite-read:${clientIp(req)}`, 60, WINDOW)) throw fail("rate_limited", 429);
    const user = await readInvite(new URL(req.url).searchParams.get("token") ?? "");
    if (!user) throw fail("invite_invalid", 410);
    return json({ ok: true, name: user.name ?? "", email: user.email ?? "", company: user.organisation_id_data?.name ?? "", role: panelOf(user) ?? null, reset: Boolean(user.activated_at), passwordMin: PASSWORD_MIN });
  } catch (e) {
    return answerError(req, e);
  }
}

export async function POST(req: Request) {
  try {
    if (!sameOrigin(req)) throw fail("forbidden", 403);
    if (!allow(`invite-set:${clientIp(req)}`, 20, WINDOW)) throw fail("rate_limited", 429);
    const body = await readBody(req);
    const session = await acceptInvite(typeof body.token === "string" ? body.token : "", body.password);
    await createSession(session);
    return json({ ok: true, role: session.role });
  } catch (e) {
    return answerError(req, e);
  }
}
