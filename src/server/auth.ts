/**
 * Sign-in against ucode and the signed-in user's profile.
 *
 * Users are rows of the ucode table `portal_user`. Each has a ucode user kind
 * (client type) that decides which panel they may open, and usually an
 * organisation. ucode checks the password; the portal then keeps its own
 * session cookie (see session.ts) and reads data with the server-side API key.
 */
import "server-only";
import type { MakerStatus, Me, Role } from "@/data/types";
import { inOrder } from "./queue";
import type { Session } from "./session";
import { UcodeError, authApi, getProject, ucode } from "./ucode";

/** The ucode table B2Tex users sign in through. */
export const LOGIN_TABLE = "portal_user";

/** ucode user kind -> portal panel. Keep in step with ucode/schema.mjs. */
const PANEL_OF_KIND: Record<string, Role> = { MANUFACTURER: "maker", BUYER: "buyer", STAFF: "admin" };

const MAKER_STATUSES: MakerStatus[] = ["basic", "verified", "audited"];

type OrgRow = {
  guid: string;
  name?: string | null;
  code?: string | null;
  kind?: string | null;
  country?: string | null;
  city?: string | null;
  maker_status?: string | null;
  status?: string | null;
};

export type UserRow = {
  guid: string;
  email?: string | null;
  name?: string | null;
  position?: string | null;
  /** The user's id in ucode's sign-in service; needed to set their password. */
  user_id_auth?: string | null;
  client_type_id?: string | null;
  organisation_id?: string | null;
  invite_nonce?: string | null;
  invited_at?: string | null;
  activated_at?: string | null;
  /** The person's role in their own company: admin | member (see team.ts). Empty on a row made before roles existed. */
  company_role?: string | null;
  /** new: the portal made the ucode account when a colleague invited the person; existing: the email already had one. */
  account_state?: string | null;
  invited_by_name?: string | null;
  /** "asked" while the person waits for a password link (see passwords.ts). */
  reset_state?: string | null;
  reset_requested_at?: string | null;
  reset_link_at?: string | null;
  reset_link_by_name?: string | null;
  /** Sessions that began before this moment are refused: set whenever the password is set. */
  sessions_from?: string | null;
  created_at?: string | null;
  client_type_id_data?: { name?: string | null } | null;
  organisation_id_data?: OrgRow | null;
};

type LoginResponse = { user_id?: string; token?: { access_token?: string } };

export type SignInResult = { ok: true; session: Session } | { ok: false; reason: "credentials" | "blocked" | "unavailable" };

/** The panel a user may open, from their ucode user kind. */
export const panelOf = (u: UserRow): Role | undefined => PANEL_OF_KIND[u.client_type_id_data?.name ?? ""];

/** The session of a user row, or null when the user has no panel or their organisation is blocked. */
export function sessionOf(u: UserRow): Session | null {
  const role = panelOf(u);
  if (!role || u.organisation_id_data?.status === "blocked") return null;
  return { uid: u.guid, role, org: u.organisation_id ?? null };
}

async function findUserByEmail(email: string): Promise<UserRow | null> {
  const exact = await ucode.list<UserRow>(LOGIN_TABLE, { email: [email] }, 2);
  if (exact[0]) return exact[0];
  // An email stored in another letter case (typed into the ucode admin by hand)
  // is missed by the exact match; the loose match finds it and we compare here.
  const loose = await ucode.list<UserRow>(LOGIN_TABLE, { email }, 20);
  return loose.find((u) => u.email?.toLowerCase() === email) ?? null;
}

/** ucode's message when it does not find the account at all. */
const ACCOUNT_NOT_FOUND = /not found|не найден/i;

/** ucode's messages for a wrong password or an unknown account. */
const WRONG_CREDENTIALS = /hashedPassword is not the hash|invalid hash type|not found|не найден|invalid password|invalid username|неверн/i;

export async function signIn(emailInput: string, password: string): Promise<SignInResult> {
  const email = emailInput.trim().toLowerCase();
  try {
    const user = await findUserByEmail(email);
    const role = user ? panelOf(user) : undefined;
    // Unknown email, or a ucode account that is not a portal user.
    if (!user || !role || !user.client_type_id) return { ok: false, reason: "credentials" };

    const { projectId, environmentId } = await getProject();
    let login: LoginResponse | undefined;
    for (let attempt = 1; login === undefined; attempt++) {
      try {
        // On the visitor's behalf, so without the API key.
        login = await authApi<LoginResponse>(
          "POST",
          "/v2/login",
          { username: email, password, tables: [], client_type: user.client_type_id, project_id: projectId, environment_id: environmentId },
          { withKey: false, headers: { "Environment-Id": environmentId } }
        );
      } catch (e) {
        if (!(e instanceof UcodeError)) throw e;
        if (e.status === 403) return { ok: false, reason: "blocked" };
        // The person's row is there, so "not found" is ucode's own trouble, which
        // it has now and then, and not a wrong password: asked once more.
        if (attempt === 1 && ACCOUNT_NOT_FOUND.test(e.detail)) {
          console.warn(`[auth] ucode did not find the account of a known user at sign-in (HTTP ${e.status}); asking again`);
          await new Promise((done) => setTimeout(done, 400));
          continue;
        }
        if (e.status === 404 || ((e.status === 400 || e.status === 401) && WRONG_CREDENTIALS.test(e.detail))) return { ok: false, reason: "credentials" };
        throw e;
      }
    }
    if (!login?.token?.access_token || login.user_id !== user.guid) return { ok: false, reason: "credentials" };
    if (user.organisation_id_data?.status === "blocked") return { ok: false, reason: "blocked" };

    return { ok: true, session: { uid: user.guid, role, org: user.organisation_id ?? null } };
  } catch (e) {
    // The message never contains the password or the API key.
    console.error("[auth] sign-in could not be completed:", e instanceof Error ? e.message : e);
    return { ok: false, reason: "unavailable" };
  }
}

/** ucode's timestamps carry no zone; they are UTC. */
const iso = (t: string) => (/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : t + "Z");

/** The moment from which a person's sessions count, to the second: a session made right after it is kept. */
export const sessionsFromNow = () => new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();

/**
 * Whether `password` is the user's password, asked of ucode like a sign-in.
 * Throws when ucode cannot be asked.
 */
export async function passwordIsRight(user: UserRow, password: string): Promise<boolean> {
  if (!user.email || !user.client_type_id) return false;
  const { projectId, environmentId } = await getProject();
  try {
    const login = await authApi<LoginResponse>(
      "POST",
      "/v2/login",
      { username: user.email.toLowerCase(), password, tables: [], client_type: user.client_type_id, project_id: projectId, environment_id: environmentId },
      { withKey: false, headers: { "Environment-Id": environmentId } }
    );
    return Boolean(login?.token?.access_token) && login.user_id === user.guid;
  } catch (e) {
    if (e instanceof UcodeError && (e.status === 403 || e.status === 404 || ((e.status === 400 || e.status === 401) && WRONG_CREDENTIALS.test(e.detail)))) return false;
    throw e;
  }
}

/**
 * Changes columns of a person's row. Every write to a row of the sign-in table
 * goes through here: for a moment after ucode has registered an account or set
 * its password, it refuses a write to the row ("Auth information not fully
 * given"). The write is then tried again, for a few seconds at most.
 */
export async function updateUser(guid: string, change: Record<string, unknown>): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ucode.update(LOGIN_TABLE, guid, change);
    } catch (e) {
      if (attempt === 6 || !(e instanceof UcodeError) || !/auth information not fully given/i.test(e.detail)) throw e;
      await new Promise((done) => setTimeout(done, 400 * attempt));
    }
  }
}

/* ---------- roles in a company ---------- */

const hasRole = (u: UserRow) => u.company_role === "admin" || u.company_role === "member";

/**
 * A company's people, the one who joined first at the top, each with a role.
 * Rows made before roles existed get one here, once: with no administrator
 * among the company's people, the one who joined first becomes it, and the
 * others are members. Call it in the company's turn (`teamQueue`).
 */
export async function peopleOf(orgId: string): Promise<UserRow[]> {
  const users = (await ucode.listAll<UserRow>(LOGIN_TABLE, { organisation_id: [orgId] })).sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));
  const first = users.some((u) => u.company_role === "admin") ? null : users[0];
  for (const u of users) {
    const role = u === first ? "admin" : hasRole(u) ? u.company_role : "member";
    if (role === u.company_role) continue;
    await updateUser(u.guid, { company_role: role });
    u.company_role = role;
  }
  return users;
}

/** The key of the queue in which a company's people are changed, one change at a time (queue.ts). */
export const teamQueue = (orgId: string) => `team:${orgId}`;

/**
 * Profile of the session's user, or null when the account is gone, blocked or
 * moved to another panel. Holds only what the browser may know: no password
 * hash, no tokens.
 */
export async function getMe(session: Session): Promise<Me | null> {
  const user = (await ucode.list<UserRow>(LOGIN_TABLE, { guid: [session.uid] }, 1))[0];
  if (!user || panelOf(user) !== session.role) return null;
  // The password was set after this session began: whoever holds the cookie signs in again.
  if (user.sessions_from && session.iat !== undefined && session.iat < Math.floor(Date.parse(iso(user.sessions_from)) / 1000)) return null;
  const org = user.organisation_id_data ?? null;
  if (org?.status === "blocked") return null;
  const makerStatus = MAKER_STATUSES.find((s) => s === org?.maker_status) ?? null;
  // B2Tex staff have no company roles. A person whose row has no role yet gets one now (see peopleOf).
  let companyRole = session.role === "admin" ? "" : (user.company_role ?? "");
  if (org && session.role !== "admin" && !hasRole(user)) companyRole = (await inOrder(teamQueue(org.guid), () => peopleOf(org.guid))).find((u) => u.guid === user.guid)?.company_role ?? "";
  return {
    role: session.role,
    user: { id: user.guid, name: user.name ?? "", email: user.email ?? "", position: user.position ?? "", manager: companyRole === "admin" },
    org: org
      ? { id: org.guid, name: org.name ?? "", kind: org.kind ?? "", country: org.country ?? "", city: org.city ?? "", makerStatus }
      : null,
  };
}
