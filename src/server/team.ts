/**
 * A company's own people (Users & roles), for manufacturers and buyers.
 *
 * People are rows of the sign-in table `portal_user`, linked to their company.
 * `company_role` says who is an administrator: they invite colleagues, set
 * roles and remove people. Everyone of the company sees the list and can
 * correct their own name and position.
 *
 * Inviting makes the account the way approving an application does (see
 * waitlist.ts): if the email has no ucode account, the portal creates one and
 * gives a link through which the person sets their password; if it has one
 * (ucode shares accounts across its projects), the person keeps that password
 * and no link is made. The portal sends no email: the administrator passes the
 * link on.
 *
 * The company always comes from the session, and a person is looked up among
 * that company's people only: someone else's colleague does not exist here.
 * Changes to one company's people run one at a time (queue.ts), so two
 * administrators cannot both remove "the other" administrator.
 */
import "server-only";
import { TEAM_ROLES, TEAM_RULES, type TeamDetails, type TeamRole, type TeamState, type TeamUser } from "@/data/team";
import type { Me } from "@/data/types";
import { fail, notFound, oneOf, text } from "./api";
import { LOGIN_TABLE, peopleOf, teamQueue, updateUser, type UserRow } from "./auth";
import { allow } from "./http";
import { issueInvite } from "./invite";
import { hasAsked, isInvited, passwordLink } from "./passwords";
import { iso } from "./orgs";
import { inOrder } from "./queue";
import { ucode } from "./ucode";
import { UCODE_EMAIL, accountExists, registerPerson } from "./waitlist";

const WINDOW = 10 * 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const actor = (me: Me) => me.user.name || me.user.email;

/**
 * Emails whose ucode account this server process began to create, and when.
 * If ucode fails half-way, an account can be left without its row; trying the
 * invite again within the hour then still knows the account is the portal's.
 * (After a restart it would count as one that existed: remove the person and
 * invite them again.)
 */
const memo = globalThis as { __b2texStartedAccounts?: Map<string, number> };
const started = (memo.__b2texStartedAccounts ??= new Map<string, number>());
const startedHere = (email: string) => Date.now() - (started.get(email) ?? 0) < 60 * 60_000;

/* ---------- who is asking ---------- */

/** The company of the signed-in manufacturer or buyer, and the kind of account its people have. */
function ownCompany(me: Me): { orgId: string; kind: "maker" | "buyer" } {
  if ((me.role !== "maker" && me.role !== "buyer") || !me.org || me.org.kind !== me.role) throw fail("forbidden", 403);
  return { orgId: me.org.id, kind: me.role };
}

/* ---------- shapes ---------- */

const roleOf = (u: UserRow): TeamRole => (u.company_role === "admin" ? "admin" : "member");
const isManager = (users: UserRow[], me: Me) => users.some((u) => u.guid === me.user.id && roleOf(u) === "admin");

/**
 * Invited: the portal made the account and the person has not set a password
 * through a link yet. (An account that existed before has a password already.)
 */
const stateOf = (u: UserRow): TeamState => (isInvited(u) ? "invited" : "active");

/** What colleagues may know of a person: never the invite key or anything of the account. */
const toUser = (u: UserRow, me: Me, manager: boolean): TeamUser => ({
  id: u.guid,
  name: u.name ?? "",
  email: u.email ?? "",
  position: u.position ?? "",
  role: roleOf(u),
  state: stateOf(u),
  joinedAt: iso(u.created_at),
  invitedBy: u.invited_by_name ?? "",
  you: u.guid === me.user.id,
  asked: manager && hasAsked(u),
});

function toTeam(users: UserRow[], me: Me): TeamDetails {
  const canManage = isManager(users, me);
  return { users: users.map((u) => toUser(u, me, canManage)), canManage, limit: TEAM_RULES.maxUsers };
}

/* ---------- reading ---------- */

/** The people of the asker's company. */
export async function listTeam(me: Me): Promise<TeamDetails> {
  const { orgId } = ownCompany(me);
  return toTeam(await inOrder(teamQueue(orgId), () => peopleOf(orgId)), me);
}

/* ---------- changing ---------- */

type Ctx = { orgId: string; kind: "maker" | "buyer"; users: UserRow[]; manager: boolean };

/** Runs one change of the asker's company's people in its turn, on the people as they are then, and answers with the people afterwards. */
async function change<T>(me: Me, work: (c: Ctx) => Promise<T>): Promise<{ team: TeamDetails; result: T }> {
  const { orgId, kind } = ownCompany(me);
  return inOrder(teamQueue(orgId), async () => {
    const users = await peopleOf(orgId);
    // The asker's own row must be among them: a person removed a moment ago changes nothing.
    if (!users.some((u) => u.guid === me.user.id)) throw fail("forbidden", 403);
    const result = await work({ orgId, kind, users, manager: isManager(users, me) });
    return { team: toTeam(await peopleOf(orgId), me), result };
  });
}

/** A person of the asker's company. Anyone else's id finds nobody. */
function member(c: Ctx, id: string): UserRow {
  const user = UUID.test(id) ? c.users.find((u) => u.guid === id) : undefined;
  if (!user) throw notFound();
  return user;
}

const mustManage = (c: Ctx) => {
  if (!c.manager) throw fail("manager_only", 403);
};

/**
 * An administrator invites a colleague: an account in the same company, with
 * a role. Resolves to the token of the invite link, or null when the email
 * already had a ucode account.
 */
export async function inviteUser(me: Me, input: Record<string, unknown>): Promise<{ team: TeamDetails; email: string; name: string; inviteToken: string | null }> {
  const name = text(input.name, TEAM_RULES.nameMax);
  if (!name) throw fail("person_name_required");
  const email = text(input.email, 200).toLowerCase();
  if (!email) throw fail("email_required");
  if (!UCODE_EMAIL.test(email)) throw fail("invalid_email");
  const role = input.role == null || input.role === "" ? "member" : oneOf(input.role, TEAM_ROLES);
  if (!role) throw fail("invalid_role");
  const position = text(input.position, TEAM_RULES.positionMax);
  if (!allow("team-invite:" + me.user.id, 15, WINDOW)) throw fail("rate_limited", 429);

  const { team, result } = await change(me, async (c) => {
    mustManage(c);
    if (c.users.length >= TEAM_RULES.maxUsers) throw fail("too_many_users", 409);
    // One portal user per email, whatever the company. Compared without case: ucode's filter is exact.
    const taken = [...(await ucode.list<UserRow>(LOGIN_TABLE, { email: [email] }, 2)), ...(await ucode.list<UserRow>(LOGIN_TABLE, { email }, 20))];
    if (taken.some((u) => u.email?.toLowerCase() === email)) throw fail("user_exists", 409);

    // Decided before ucode is asked, and written with the row: an account that
    // existed keeps its password, so it must never get a "set your password" link.
    // An account this server began to create a moment ago is ours, also when
    // ucode failed half-way and it now looks as if it had been there.
    const state = startedHere(email) || !(await accountExists(email)) ? "new" : "existing";
    if (state === "new") started.set(email, Date.now());
    const extra = { name, position, company_role: role, account_state: state, invited_by_name: actor(me) };
    const user = await registerPerson(c.kind, email, { organisation_id: c.orgId, ...extra });
    started.delete(email);
    // Registration may not copy every extra column.
    const missing = Object.fromEntries(Object.entries(extra).filter(([k, v]) => (user as Record<string, unknown>)[k] !== v));
    if (user.organisation_id !== c.orgId) Object.assign(missing, { organisation_id: c.orgId });
    if (Object.keys(missing).length) await updateUser(user.guid, missing);
    return state === "new" ? issueInvite(user.guid) : null;
  });
  return { team, email, name, inviteToken: result };
}

/**
 * A password link for a colleague: a fresh invite link when they have not set
 * a password yet, otherwise a link through which they set a new one (their
 * old password works until then). Earlier links stop working. Only for an
 * account the portal made, and never for oneself.
 */
export async function newInviteLink(me: Me, id: string): Promise<{ team: TeamDetails; email: string; name: string; inviteToken: string; reset: boolean }> {
  if (!allow("team-invite:" + me.user.id, 15, WINDOW)) throw fail("rate_limited", 429);
  let found: UserRow | undefined;
  const { team, result } = await change(me, async (c) => {
    mustManage(c);
    found = member(c, id);
    if (found.guid === me.user.id) throw fail("cannot_reset_self", 409);
    return passwordLink(found, actor(me));
  });
  return { team, email: found?.email ?? "", name: found?.name ?? "", inviteToken: result, reset: found ? !isInvited(found) : false };
}

/** How many colleagues wait for a password link, for an administrator's menu badge. */
export async function teamWaiting(me: Me): Promise<number> {
  const { orgId } = ownCompany(me);
  if (!me.user.manager) return 0;
  return (await ucode.listAll<UserRow>(LOGIN_TABLE, { organisation_id: [orgId], reset_state: ["asked"] })).length;
}

/**
 * Changes a person's name, position or role. Everyone may correct their own
 * name and position; the rest is the administrators'. The last administrator
 * stays one.
 */
export async function updateMember(me: Me, id: string, input: Record<string, unknown>): Promise<TeamDetails> {
  const name = text(input.name, TEAM_RULES.nameMax);
  if (!name) throw fail("person_name_required");
  const position = text(input.position, TEAM_RULES.positionMax);
  const role = input.role == null || input.role === "" ? null : oneOf(input.role, TEAM_ROLES);
  if (input.role != null && input.role !== "" && !role) throw fail("invalid_role");
  if (!allow("team:" + me.user.id, 60, WINDOW)) throw fail("rate_limited", 429);

  const { team } = await change(me, async (c) => {
    const user = member(c, id);
    const self = user.guid === me.user.id;
    if (!c.manager && !self) throw fail("manager_only", 403);
    const next: Partial<UserRow> = {};
    if ((user.name ?? "") !== name) next.name = name;
    if ((user.position ?? "") !== position) next.position = position;
    if (role && role !== roleOf(user)) {
      mustManage(c);
      // Someone who can sign in must stay an administrator: a colleague who has not set a password yet does not count.
      if (role === "member" && stateOf(user) === "active" && c.users.filter((u) => roleOf(u) === "admin" && stateOf(u) === "active").length < 2) throw fail("last_admin", 409);
      next.company_role = role;
    }
    // Only these columns: ucode writes just what is sent to a row of the sign-in table.
    if (Object.keys(next).length) await updateUser(user.guid, next);
  });
  return team;
}

/**
 * An administrator removes a colleague: the person's row goes, and with it
 * their access, at once. (ucode then also unlinks the account from the
 * project.) Nobody removes themselves, so an administrator always remains.
 */
export async function removeMember(me: Me, id: string): Promise<TeamDetails> {
  if (!allow("team:" + me.user.id, 60, WINDOW)) throw fail("rate_limited", 429);
  const { team } = await change(me, async (c) => {
    mustManage(c);
    const user = member(c, id);
    if (user.guid === me.user.id) throw fail("cannot_remove_self", 409);
    await ucode.remove(LOGIN_TABLE, user.guid);
  });
  return team;
}
