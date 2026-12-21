/**
 * One person of the signed-in user's own company. The id finds only a person of that company.
 * POST   /api/team/{id}: { action, ... }
 *   update  { name, position?, role? }  everyone their own name and position; an administrator
 *                                       anyone's, and the role (the last administrator stays one)
 *   link                                an administrator makes a password link for a colleague: an
 *                                       invite link before the first password, otherwise one that
 *                                       sets a new password (`invite.reset`); answers `invite`
 * DELETE /api/team/{id}: an administrator removes a colleague (never themselves).
 * Each answers the company's people as they are afterwards.
 */
import { fail, oneOf, route } from "@/server/api";
import { langOf, sendLetter, welcomeUrl } from "@/server/mail";
import { newInviteLink, removeMember, updateMember } from "@/server/team";

type Params = { id: string };

const portalOrigin = (req: Request) => req.headers.get("origin") || new URL(req.url).origin;

export const POST = route<Params>(["maker", "buyer"], async ({ req, me, params, body }) => {
  const action = oneOf(body.action, ["update", "link"] as const);
  if (action === "update") return { ...(await updateMember(me, params.id, body)) };
  if (action === "link") {
    const { team, email, name, inviteToken, reset } = await newInviteLink(me, params.id);
    const mailed = await sendLetter(email, reset ? "reset" : "invited", langOf(req), { name, company: me.org?.name, by: me.user.name, url: welcomeUrl(inviteToken) });
    return { ...team, invite: { email, name, url: `${portalOrigin(req)}/welcome?token=${encodeURIComponent(inviteToken)}`, reset, mailed } };
  }
  throw fail("invalid_action");
});

export const DELETE = route<Params>(["maker", "buyer"], async ({ me, params }) => ({ ...(await removeMember(me, params.id)) }));
