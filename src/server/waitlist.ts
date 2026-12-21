/**
 * Waitlist applications (from the landing page) and their moderation.
 * Approving one creates the company and the person's account.
 *
 * Two kinds of account come out of an approval:
 *  - "new": the email had no ucode account. The portal creates one and the
 *    person sets a password through an invite link (see invite.ts).
 *  - "existing": the email already has a ucode account, perhaps from another
 *    product built on ucode. ucode shares one account per email across all its
 *    projects, so the portal links it and never touches its password: the
 *    person signs in with the password they already have.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import type { Application } from "@/data/backend";
import type { Me } from "@/data/types";
import { fail, notFound, text } from "./api";
import { LOGIN_TABLE, type UserRow, updateUser } from "./auth";
import { issueInvite } from "./invite";
import { iso, newCode, type OrgRow } from "./orgs";
import { grantWelcome } from "./tokens";
import { UcodeError, authApi, getProject, ucode } from "./ucode";

type AppRow = {
  guid: string;
  role?: string | null;
  full_name?: string | null;
  email?: string | null;
  company?: string | null;
  category?: string | null;
  exports_now?: string | null;
  country?: string | null;
  volume?: string | null;
  phone?: string | null;
  lang?: string | null;
  status?: string | null;
  decision_comment?: string | null;
  decided_at?: string | null;
  decided_by_name?: string | null;
  user_id?: string | null;
  account_state?: string | null;
  organisation_id?: string | null;
  organisation_id_data?: OrgRow | null;
  created_at?: string | null;
};

const STATUSES = ["new", "contacted", "approved", "rejected"] as const;

/** The email format ucode accepts when it creates an account (no "+", for one). */
export const UCODE_EMAIL = /^[\w.-]+@([\w-]+\.)+[\w-]{2,}$/;

function toApplication(r: AppRow, user?: UserRow | null): Application {
  const org = r.organisation_id_data;
  return {
    id: r.guid,
    role: r.role === "buyer" ? "buyer" : "maker",
    name: r.full_name ?? "",
    email: r.email ?? "",
    company: r.company ?? "",
    category: r.category ?? "",
    exportsNow: r.exports_now ?? "",
    country: r.country ?? "",
    volume: r.volume ?? "",
    phone: r.phone ?? "",
    lang: r.lang ?? "",
    status: STATUSES.find((s) => s === r.status) ?? "new",
    comment: r.decision_comment ?? "",
    decidedAt: iso(r.decided_at),
    decidedBy: r.decided_by_name ?? "",
    createdAt: iso(r.created_at),
    organisation: org && r.organisation_id ? { id: org.guid, name: org.name ?? "", code: org.code ?? "" } : null,
    account: r.account_state === "new" || r.account_state === "existing" ? r.account_state : "",
    activated: Boolean(user?.activated_at),
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function findRow(id: string): Promise<AppRow> {
  const row = UUID.test(id) ? (await ucode.list<AppRow>("waitlist", { guid: [id] }, 1))[0] : undefined;
  if (!row) throw notFound();
  return row;
}

const userOf = async (r: AppRow) => (r.user_id ? ((await ucode.list<UserRow>(LOGIN_TABLE, { guid: [r.user_id] }, 1))[0] ?? null) : null);

/** All applications, newest first. */
export async function listApplications(): Promise<Application[]> {
  // ucode cannot sort by creation time, so it is done here.
  return (await ucode.list<AppRow>("waitlist", {}, 500)).map((r) => toApplication(r)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** The applications that wait for a decision: new ones and those a moderator has been in touch with. */
export async function applicationsWaiting(): Promise<number> {
  return (await ucode.listAll<{ guid: string }>("waitlist", { status: ["new", "contacted"] })).length;
}

export async function getApplication(id: string): Promise<Application> {
  const row = await findRow(id);
  return toApplication(row, await userOf(row));
}

const decidedBy = (me: Me) => ({ decided_at: new Date().toISOString(), decided_by_name: me.user.name || me.user.email });

/** The moderator notes that they have been in touch. */
export async function markContacted(id: string): Promise<Application> {
  const row = await findRow(id);
  if (row.status !== "new") throw fail("not_open", 409);
  await ucode.update("waitlist", row.guid, { status: "contacted" });
  return getApplication(id);
}

export async function rejectApplication(id: string, me: Me, comment: string): Promise<Application> {
  const row = await findRow(id);
  if (row.status !== "new" && row.status !== "contacted") throw fail("not_open", 409);
  if (!comment) throw fail("comment_required");
  await ucode.update("waitlist", row.guid, { status: "rejected", decision_comment: comment, ...decidedBy(me) });
  return getApplication(id);
}

/* ---------- approval ---------- */

let kinds: Promise<Record<"maker" | "buyer", { clientTypeId: string; roleId: string }>> | null = null;

/** ucode ids of the user kind and role for manufacturers and buyers (asked once per server process). */
export function userKinds() {
  kinds ??= (async () => {
    const find = async (name: string) => {
      const kind = (await ucode.list<{ guid: string }>("client_type", { name: [name] }, 1))[0];
      const role = kind ? (await ucode.list<{ guid: string }>("role", { client_type_id: [kind.guid] }, 1))[0] : undefined;
      if (!kind || !role) throw new Error(`ucode user kind ${name} or its role is missing; run "node ucode/sync.mjs"`);
      return { clientTypeId: kind.guid, roleId: role.guid };
    };
    return { maker: await find("MANUFACTURER"), buyer: await find("BUYER") };
  })().catch((e) => {
    kinds = null; // do not cache a failure
    throw e;
  });
  return kinds;
}

/** Whether ucode already has an account for this email, in any of its projects. */
export async function accountExists(email: string): Promise<boolean> {
  try {
    const d = await authApi<{ user_id?: string }>("POST", "/v2/user/check", { email });
    return Boolean(d?.user_id);
  } catch (e) {
    // ucode answers "not found" with HTTP 500.
    if (e instanceof UcodeError && /not found/i.test(e.detail)) return false;
    throw e;
  }
}

/**
 * Registers a ucode account together with its row in the sign-in table, and
 * resolves to the row. `columns` are the row's own columns (name, company, ...).
 *
 * ucode's registration fails now and then with an error of its own ("user not
 * found") although nothing is wrong with the request. So it is tried up to
 * three times, and a row that is there in spite of an error counts. A refusal
 * (a 4xx answer) is not tried again.
 */
export async function registerPerson(kind: "maker" | "buyer", email: string, columns: Record<string, unknown>): Promise<UserRow> {
  const { projectId, environmentId } = await getProject();
  const ids = (await userKinds())[kind];
  const find = async () => (await ucode.list<UserRow>(LOGIN_TABLE, { email: [email] }, 1))[0];
  const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
  let problem: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    problem = undefined;
    try {
      await authApi("POST", `/v2/register?project-id=${projectId}`, {
        data: {
          type: "email",
          email,
          // A throwaway: ucode keeps the password given here readable in its
          // `person` table. The real one is set through the invite link.
          password: randomBytes(24).toString("base64url"),
          client_type_id: ids.clientTypeId,
          role_id: ids.roleId,
          project_id: projectId,
          environment_id: environmentId,
          ...columns,
        },
      });
    } catch (e) {
      problem = e;
    }
    let user = await find();
    if (!user && !problem) {
      await pause(600);
      user = await find();
    }
    if (user) return user;
    if (!(problem instanceof UcodeError) || problem.status < 500) break;
    console.error(`[accounts] ucode could not register an account (attempt ${attempt}): ${problem.detail}`);
    await pause(700 * attempt);
  }
  throw problem ?? new Error("ucode registered the user but the row is missing");
}

/**
 * Approves an application: creates the company and the person's account.
 * Returns the application and, for a new account, the token of the invite link.
 *
 * Every step records what it did on the application before the next one runs,
 * so approving again after a failure continues instead of creating duplicates.
 */
export async function approveApplication(id: string, me: Me): Promise<{ application: Application; inviteToken: string | null }> {
  let row = await findRow(id);
  if (row.status === "rejected") throw fail("not_open", 409);
  if (row.status === "approved" && row.user_id) throw fail("already_approved", 409);

  const email = (row.email ?? "").trim().toLowerCase();
  if (!UCODE_EMAIL.test(email)) throw fail("email_format");
  const role = row.role === "buyer" ? "buyer" : "maker";

  let user = (await ucode.list<UserRow>(LOGIN_TABLE, { email: [email] }, 1))[0] ?? null;
  // `account_state` is set once an attempt reaches the account step. A portal user
  // found before that was not made by this application: the email is taken.
  if (user && !row.account_state && user.guid !== row.user_id) throw fail("user_exists", 409);

  // 1. The company.
  let orgId = row.organisation_id ?? "";
  if (!orgId) {
    const org = await ucode.create<OrgRow>("organisation", {
      name: text(row.company, 160) || text(row.full_name, 160) || email,
      kind: role,
      country: role === "maker" ? "Uzbekistan" : text(row.country, 80),
      code: await newCode(role),
      ...(role === "maker" ? { maker_status: "basic" } : {}),
      status: "active",
    });
    orgId = org.guid;
    await ucode.update("waitlist", row.guid, { organisation_id: orgId });
  }
  // The new company's welcome tokens. Given once, so a repeated approval adds nothing.
  await grantWelcome(orgId);

  // 2. The account. Its kind is written before ucode is asked: "creating" when
  //    the email has no ucode account yet. An account found on a second attempt
  //    is then known to be the one we made, and may get an invite link.
  let state = row.account_state ?? "";
  if (!user) {
    if (!state) state = (await accountExists(email)) ? "existing" : "creating";
    await ucode.update("waitlist", row.guid, { account_state: state });
    user = await registerPerson(role, email, { name: text(row.full_name, 120), organisation_id: orgId });
    // The company's first person is its administrator (Users & roles).
    await updateUser(user.guid, { company_role: "admin" });
  }
  if (state !== "existing") state = "new";

  // 3. The invite link, for an account we created.
  const inviteToken = state === "new" ? await issueInvite(user.guid) : null;

  await ucode.update("waitlist", row.guid, { status: "approved", account_state: state, user_id: user.guid, decision_comment: "", ...decidedBy(me) });
  row = await findRow(id);
  return { application: toApplication(row, user), inviteToken };
}

/** A fresh invite link for an approved person who has not set a password yet. The old link stops working. */
export async function reissueInvite(id: string): Promise<string> {
  const row = await findRow(id);
  if (row.status !== "approved" || row.account_state !== "new" || !row.user_id) throw fail("no_invite", 409);
  const user = await userOf(row);
  if (!user) throw fail("no_invite", 409);
  if (user.activated_at) throw fail("already_activated", 409);
  return issueInvite(user.guid);
}
