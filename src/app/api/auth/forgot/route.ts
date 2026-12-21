/**
 * POST /api/auth/forgot { email }: "Forgot your password?" on the sign-in page.
 * With email set up, the person is mailed a link for setting a new password. Otherwise a request
 * is left that the person's company administrator and B2Tex staff see; they pass on a link.
 * Always answers { ok: true, byEmail } for an address that looks like one, whether or not it has
 * an account: a public page must not tell which emails are users. `byEmail` only says that the
 * portal sends letters at all. Errors: invalid | rate_limited.
 */
import { after } from "next/server";
import { allow, clientIp, json, sameOrigin } from "@/server/http";
import { langOf, mailReady } from "@/server/mail";
import { requestReset } from "@/server/passwords";

const EMAIL = /^\S+@\S+\.\S+$/;
const WINDOW = 10 * 60_000;

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false, error: "forbidden" }, 403);
  const body = (await req.json().catch(() => null)) as { email?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  if (!EMAIL.test(email) || email.length > 200) return json({ ok: false, error: "invalid" }, 400);
  // One visitor, and one address from anywhere: a request is cheap to make and somebody has to read it.
  if (!allow(`forgot:${clientIp(req)}`, 20, WINDOW) || !allow(`forgot:*:${email.toLowerCase()}`, 3, WINDOW)) return json({ ok: false, error: "rate_limited" }, 429);
  // The work runs after the answer is sent: how long it takes (a letter is slower than nothing)
  // must not show which addresses exist. An error is logged and changes nothing in the answer.
  const lang = langOf(req);
  after(async () => {
    try {
      await requestReset(email, lang);
    } catch (e) {
      console.error("[auth] a password request could not be handled:", e instanceof Error ? e.message : e);
    }
  });
  return json({ ok: true, byEmail: mailReady() });
}
