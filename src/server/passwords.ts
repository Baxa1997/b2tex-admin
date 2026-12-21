/**
 * Passwords after the first one: forgetting, resetting and changing.
 *
 * With email set up (mail.ts), "Forgot your password?" on the sign-in page
 * mails the person a link at once, and nobody else has to act. Without it, or
 * when the letter cannot be sent:
 *   - the request is left on the person's row. An administrator of their
 *     company (Users & roles) and B2Tex staff (Admin → Password requests) see it.
 *   - Either of them makes a password link and passes it on.
 * The link is an invite link (invite.ts): it works once and for 7 days, and
 * the old password keeps working until the link is used. Further:
 *   - Setting a password ends the person's other sessions (auth.ts).
 *   - A signed-in person changes their own password by giving the current one.
 *
 * Only for accounts the portal created. If the email already had a ucode
 * account when the person joined, that password belongs to ucode (it is shared
 * with ucode's other projects) and is never set from here.
 */
import "server-only";
import type { PasswordRequest } from "@/data/team";
import type { Me } from "@/data/types";
import { fail, notFound } from "./api";
import { LOGIN_TABLE, panelOf, passwordIsRight, sessionOf, sessionsFromNow, type UserRow, updateUser } from "./auth";
import { issueInvite, passwordProblem } from "./invite";
import { type MailLang, mailReady, sendLetter, welcomeUrl } from "./mail";
import { iso } from "./orgs";
import type { Session } from "./session";
import { authApi, ucode } from "./ucode";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether the person waits for a password link. */
export const hasAsked = (u: UserRow) => u.reset_state === "asked";

/** A person who has an account and has not set a password yet. */
export const isInvited = (u: UserRow) => !u.activated_at && (Boolean(u.invite_nonce) || u.account_state === "new");

/**
 * Whether the portal made this person's ucode account, so its password is the
 * portal's to set. The row says so for people a colleague invited and for
 * everyone who has used a link; for a person from an application, the
 * application does (waitlist.ts), and the answer is then kept on the row.
 */
export async function madeByPortal(user: UserRow): Promise<boolean> {
  if (user.account_state === "new") return true;
  if (user.account_state === "existing") return false;
  const application = (await ucode.list<{ guid: string; account_state?: string | null }>("waitlist", { user_id: [user.guid] }, 1))[0];
  const state = application?.account_state === "new" ? "new" : application?.account_state === "existing" ? "existing" : "";
  if (state) await updateUser(user.guid, { account_state: state }).catch(() => undefined);
  return state === "new";
}

/* ---------- "Forgot your password?" ---------- */

/**
 * Notes that the person with this email asks for a new password. Says nothing
 * back: whether an email has an account is nobody's business on a public page.
 */
export async function requestReset(emailInput: string, lang: MailLang = "en"): Promise<void> {
  const email = emailInput.trim().toLowerCase();
  const found = [...(await ucode.list<UserRow>(LOGIN_TABLE, { email: [email] }, 2)), ...(await ucode.list<UserRow>(LOGIN_TABLE, { email }, 20))];
  const user = found.find((u) => u.email?.toLowerCase() === email);
  // An account without a panel, or of a blocked company, could not sign in with any password.
  if (!user || !sessionOf(user)) return;
  // The link goes to the mailbox, so only its owner gets it and nobody has to pass it on.
  if (mailReady() && user.user_id_auth && (await madeByPortal(user))) {
    const first = isInvited(user);
    const token = await passwordLink(user, "email");
    if (await sendLetter(user.email ?? email, first ? "first" : "reset", lang, { name: user.name ?? "", url: welcomeUrl(token) })) return;
  }
  await updateUser(user.guid, { reset_state: "asked", reset_requested_at: new Date().toISOString() });
}

/* ---------- making a link ---------- */

/**
 * A password link for a person: an invite link when they have not set a
 * password yet, otherwise a link that sets a new one. Earlier links stop
 * working; the request, if there was one, is answered. `by` is who made it.
 */
export async function passwordLink(user: UserRow, by: string): Promise<string> {
  if (!user.user_id_auth || !(await madeByPortal(user))) throw fail("password_elsewhere", 409);
  const token = await issueInvite(user.guid);
  await updateUser(user.guid, { reset_state: "", ...(isInvited(user) ? {} : { reset_link_at: new Date().toISOString(), reset_link_by_name: by }) });
  return token;
}

/* ---------- B2Tex staff ---------- */

const toRequest = (u: UserRow): PasswordRequest => ({
  id: u.guid,
  name: u.name ?? "",
  email: u.email ?? "",
  panel: panelOf(u) ?? null,
  company: u.organisation_id_data ? { name: u.organisation_id_data.name ?? "", code: u.organisation_id_data.code ?? "", kind: u.organisation_id_data.kind ?? "" } : null,
  askedAt: iso(u.reset_requested_at),
  invited: isInvited(u),
});

const askedRows = async () => (await ucode.listAll<UserRow>(LOGIN_TABLE, { reset_state: ["asked"] })).sort((a, b) => (a.reset_requested_at ?? "").localeCompare(b.reset_requested_at ?? ""));

/** Everyone who waits for a password link, the longest wait first. For B2Tex staff. */
export const resetRequests = async (): Promise<PasswordRequest[]> => (await askedRows()).map(toRequest);

export const resetRequestCount = async (): Promise<number> => (await askedRows()).length;

async function anyUser(id: string): Promise<UserRow> {
  const user = UUID.test(id) ? (await ucode.list<UserRow>(LOGIN_TABLE, { guid: [id] }, 1))[0] : undefined;
  if (!user) throw notFound();
  return user;
}

/** Staff make a password link for any person of the portal, but not for themselves. */
export async function staffLink(me: Me, id: string): Promise<{ email: string; name: string; inviteToken: string; reset: boolean }> {
  const user = await anyUser(id);
  if (user.guid === me.user.id) throw fail("cannot_reset_self", 409);
  return { email: user.email ?? "", name: user.name ?? "", inviteToken: await passwordLink(user, `B2Tex · ${me.user.name || me.user.email}`), reset: !isInvited(user) };
}

/** Staff put a request aside without a link (the person signed in after all, or it was not them). */
export async function dismissRequest(id: string): Promise<void> {
  const user = await anyUser(id);
  if (hasAsked(user)) await updateUser(user.guid, { reset_state: "" });
}

/* ---------- changing one's own ---------- */

/**
 * A signed-in person changes their password: the current one is checked with
 * ucode first. Their other sessions end; resolves to a fresh session for this
 * browser.
 */
export async function changePassword(me: Me, current: unknown, next: unknown): Promise<Session> {
  const user = (await ucode.list<UserRow>(LOGIN_TABLE, { guid: [me.user.id] }, 1))[0];
  const session = user ? sessionOf(user) : null;
  if (!user || !session || !user.user_id_auth) throw fail("forbidden", 403);
  if (!(await madeByPortal(user))) throw fail("password_elsewhere", 409);
  if (typeof current !== "string" || !current || current.length > 200) throw fail("wrong_password");
  const problem = passwordProblem(next, user.email ?? "");
  if (problem) throw fail(problem);
  if (next === current) throw fail("password_same");
  if (!(await passwordIsRight(user, current))) throw fail("wrong_password");
  // ucode's password call stores a hash only.
  await authApi("PUT", "/v2/reset-password", { user_id: user.user_id_auth, password: next });
  // A link made before is of no use now, and a request is answered.
  await updateUser(user.guid, { sessions_from: sessionsFromNow(), invite_nonce: "", reset_state: "", activated_at: new Date().toISOString() });
  return session;
}
