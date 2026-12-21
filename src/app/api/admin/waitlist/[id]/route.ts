/**
 * GET  /api/admin/waitlist/{id}: one application.
 * POST /api/admin/waitlist/{id}: { action, comment? }
 *   contacted  the moderator has been in touch
 *   reject     needs `comment`
 *   approve    creates the company and the account; answers `inviteUrl` for a new account
 *   invite     a fresh invite link for a person who has not set a password yet
 * Both email the person, in the language of their application, when sending is set up
 * (server/mail.ts), and answer `mailed`. The link is still answered, as a way to send it by hand.
 */
import { fail, oneOf, route, text } from "@/server/api";
import type { Application } from "@/data/backend";
import { mailLang, sendLetter, welcomeUrl } from "@/server/mail";
import { approveApplication, getApplication, markContacted, reissueInvite, rejectApplication } from "@/server/waitlist";

type Params = { id: string };

/** The address the moderator's browser uses for the portal; invite links are built on it. */
const portalOrigin = (req: Request) => req.headers.get("origin") || new URL(req.url).origin;
const inviteUrl = (req: Request, token: string) => `${portalOrigin(req)}/welcome?token=${encodeURIComponent(token)}`;
/** The letter about the approval: with the link for a new account, without one when the email already had an account. */
const tell = (a: Application, token: string | null) => sendLetter(a.email, "approved", mailLang(a.lang), { name: a.name, company: a.organisation?.name || a.company, url: token ? welcomeUrl(token) : undefined });

export const GET = route<Params>(["admin"], async ({ params }) => ({ application: await getApplication(params.id) }));

export const POST = route<Params>(["admin"], async ({ req, params, body, me }) => {
  const action = oneOf(body.action, ["contacted", "reject", "approve", "invite"]);
  if (action === "contacted") return { application: await markContacted(params.id) };
  if (action === "reject") return { application: await rejectApplication(params.id, me, text(body.comment, 1000)) };
  if (action === "approve") {
    const { application, inviteToken } = await approveApplication(params.id, me);
    return { application, inviteUrl: inviteToken ? inviteUrl(req, inviteToken) : null, mailed: await tell(application, inviteToken) };
  }
  if (action === "invite") {
    const token = await reissueInvite(params.id);
    const application = await getApplication(params.id);
    return { application, inviteUrl: inviteUrl(req, token), mailed: await tell(application, token) };
  }
  throw fail("invalid_action");
});
