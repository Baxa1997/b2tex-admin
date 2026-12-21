/**
 * POST /api/admin/passwords/{user id}: { action }, for B2Tex staff, for any person of the portal.
 *   link     a password link for the person, to send to their email: an invite link before the
 *            first password, otherwise one that sets a new password (`invite.reset`); their old
 *            password works until it is used. Refused for an account whose password belongs to
 *            ucode (`password_elsewhere`) and for oneself.
 *   dismiss  puts the person's request aside without a link
 * Answers the requests that still wait, and `invite` for a link.
 */
import { fail, oneOf, route } from "@/server/api";
import { allow } from "@/server/http";
import { langOf, sendLetter, welcomeUrl } from "@/server/mail";
import { dismissRequest, resetRequests, staffLink } from "@/server/passwords";

type Params = { id: string };

const portalOrigin = (req: Request) => req.headers.get("origin") || new URL(req.url).origin;

export const POST = route<Params>(["admin"], async ({ req, me, params, body }) => {
  const action = oneOf(body.action, ["link", "dismiss"] as const);
  if (action === "dismiss") {
    await dismissRequest(params.id);
    return { requests: await resetRequests() };
  }
  if (action === "link") {
    if (!allow("staff-link:" + me.user.id, 60, 10 * 60_000)) throw fail("rate_limited", 429);
    const { email, name, inviteToken, reset } = await staffLink(me, params.id);
    const mailed = await sendLetter(email, reset ? "reset" : "first", langOf(req), { name, url: welcomeUrl(inviteToken) });
    return { requests: await resetRequests(), invite: { email, name, url: `${portalOrigin(req)}/welcome?token=${encodeURIComponent(inviteToken)}`, reset, mailed } };
  }
  throw fail("invalid_action");
});
