/**
 * POST /api/auth/login  { email, password }
 * Checks the password with ucode and sets the session cookie.
 * Answers { ok: true, role } or { ok: false, error } where error is one of
 * invalid | credentials | blocked | rate_limited | unavailable.
 */
import { signIn } from "@/server/auth";
import { allow, clientIp, json, sameOrigin } from "@/server/http";
import { createSession } from "@/server/session";

const EMAIL = /^\S+@\S+\.\S+$/;

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false, error: "forbidden" }, 403);

  const body = (await req.json().catch(() => null)) as { email?: unknown; password?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!EMAIL.test(email) || email.length > 200 || !password || password.length > 200) return json({ ok: false, error: "invalid" }, 400);

  // Slows down password guessing. Three counters per 10 minutes: one visitor on
  // one account, one visitor overall, and one account from anywhere. The last
  // one still holds when the visitor's address is faked or keeps changing.
  const ip = clientIp(req);
  const account = email.toLowerCase();
  const window = 10 * 60_000;
  if (!allow(`login:${ip}:${account}`, 8, window) || !allow(`login:${ip}`, 40, window) || !allow(`login:*:${account}`, 20, window)) {
    return json({ ok: false, error: "rate_limited" }, 429);
  }

  const result = await signIn(email, password);
  if (!result.ok) return json({ ok: false, error: result.reason }, result.reason === "unavailable" ? 503 : result.reason === "blocked" ? 403 : 401);

  try {
    await createSession(result.session);
  } catch (e) {
    console.error("[auth] session could not be created:", e instanceof Error ? e.message : e);
    return json({ ok: false, error: "unavailable" }, 503);
  }
  return json({ ok: true, role: result.session.role });
}
