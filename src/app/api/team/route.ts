/**
 * The people of the signed-in user's own company (Users & roles), for manufacturers and buyers.
 * GET  /api/team: the company's people, and whether the asker is an administrator of it.
 * POST /api/team { name, email, position?, role? }: an administrator invites a colleague. Answers
 *      the people and `invite`: the link to pass on to the person, or `url: null` when their email
 *      already had a ucode account (they sign in with the password they have). The person is
 *      emailed too when sending is set up (`invite.mailed`).
 * The company is the one of the session; nothing in the body can name another.
 */
import { route } from "@/server/api";
import { langOf, sendLetter, welcomeUrl } from "@/server/mail";
import { inviteUser, listTeam } from "@/server/team";

/** The address the asker's browser uses for the portal; invite links are built on it. */
const portalOrigin = (req: Request) => req.headers.get("origin") || new URL(req.url).origin;
const inviteUrl = (req: Request, token: string) => `${portalOrigin(req)}/welcome?token=${encodeURIComponent(token)}`;

export const GET = route(["maker", "buyer"], async ({ me }) => ({ ...(await listTeam(me)) }));

export const POST = route(["maker", "buyer"], async ({ req, me, body }) => {
  const { team, email, name, inviteToken } = await inviteUser(me, body);
  const mailed = await sendLetter(email, "invited", langOf(req), { name, company: me.org?.name, by: me.user.name, url: inviteToken ? welcomeUrl(inviteToken) : undefined });
  return { ...team, invite: { email, name, url: inviteToken ? inviteUrl(req, inviteToken) : null, mailed } };
});
