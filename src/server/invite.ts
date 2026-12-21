/**
 * Invite links: how a newly created user sets their first password, and how
 * a person who forgot theirs sets a new one (passwords.ts makes those links).
 *
 * A link carries a token signed by the portal with the user's id and a random
 * key. The same key is stored in the user's row (`invite_nonce`), so only the
 * latest link works and it works once. Links expire after 7 days.
 *
 * Only for accounts the portal created itself. If the email already had a ucode
 * account, the person keeps that password: ucode shares one account across all
 * its projects, and setting a password here would change it everywhere.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { fail } from "./api";
import { LOGIN_TABLE, sessionOf, sessionsFromNow, updateUser, type UserRow } from "./auth";
import { secret, type Session } from "./session";
import { authApi, ucode } from "./ucode";

const VALID_FOR = "7d";
export const PASSWORD_MIN = 8;
const PASSWORD_MAX = 200;

/** Makes a new link key for the user and returns the token for the link. Earlier links stop working. */
export async function issueInvite(userId: string): Promise<string> {
  const nonce = randomBytes(18).toString("base64url");
  // Often the first write to a row registered a moment ago: see updateUser.
  await updateUser(userId, { invite_nonce: nonce, invited_at: new Date().toISOString() });
  return new SignJWT({ use: "invite", key: nonce }).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuedAt().setExpirationTime(VALID_FOR).sign(secret());
}

/** The user a token invites, or null when the link is malformed, expired, replaced or already used. */
export async function readInvite(token: string): Promise<UserRow | null> {
  let userId: string;
  let key: string;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (payload.use !== "invite" || typeof payload.sub !== "string" || typeof payload.key !== "string" || !payload.key) return null;
    userId = payload.sub;
    key = payload.key;
  } catch {
    return null;
  }
  const user = (await ucode.list<UserRow>(LOGIN_TABLE, { guid: [userId] }, 1))[0];
  return user && user.invite_nonce === key ? user : null;
}

/** Why a password is not acceptable, or null when it is fine. */
export function passwordProblem(password: unknown, email: string): string | null {
  if (typeof password !== "string" || password.length < PASSWORD_MIN) return "password_short";
  if (password.length > PASSWORD_MAX) return "password_long";
  if (password.toLowerCase() === email.toLowerCase()) return "password_is_email";
  return null;
}

/** Sets the invited user's password and uses up the link. Returns their session, for signing them in at once. */
export async function acceptInvite(token: string, password: unknown): Promise<Session> {
  const user = await readInvite(token);
  if (!user || !user.user_id_auth) throw fail("invite_invalid", 410);
  const problem = passwordProblem(password, user.email ?? "");
  if (problem) throw fail(problem);
  const session = sessionOf(user);
  if (!session) throw fail("blocked", 403);

  // Use up the link first, so it can never set a password twice. If ucode then
  // refuses the password, put the key back so the person can try again.
  await updateUser(user.guid, { invite_nonce: "" });
  try {
    // ucode's password call stores a hash only (a password given at registration is kept readable).
    await authApi("PUT", "/v2/reset-password", { user_id: user.user_id_auth, password });
  } catch (e) {
    await updateUser(user.guid, { invite_nonce: user.invite_nonce }).catch(() => undefined);
    throw e;
  }
  // A link is only ever made for an account the portal created (see passwords.ts), so the row may say so.
  // Sessions that began before now end: after a reset, whoever else held the account is out.
  await updateUser(user.guid, { activated_at: new Date().toISOString(), sessions_from: sessionsFromNow(), reset_state: "", account_state: "new" });
  return session;
}
