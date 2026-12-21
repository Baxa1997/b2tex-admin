/**
 * Buyer companies as B2Tex staff see them (Admin → Buyers): the list, one
 * company with everything known about it, and blocking.
 *
 * Nothing here is stored for the purpose: a buyer's figures are counted from
 * what it did. Its users are rows of `portal_user`, the passports it opened
 * rows of `factory_unlock`, its requests rows of `buyer_request`, its tenders
 * rows of `tender`, its tokens the sum of its `token_entry` rows.
 *
 * Blocking sets `organisation.status` to "blocked", with who did it, when and
 * why. From then on the company's people are signed out and cannot sign in
 * (auth.ts), factories cannot write to its requests (requests.ts), and its
 * tenders take no proposals (tenders.ts).
 */
import "server-only";
import type { Buyer, BuyerApplication, BuyerDetails, BuyerStatus, BuyerUser, OpenedPassport } from "@/data/buyers";
import type { Me } from "@/data/types";
import { fail, notFound } from "./api";
import { LOGIN_TABLE, type UserRow } from "./auth";
import { changesOfOrg, toProfile } from "./company";
import { iso, type OrgRow } from "./orgs";
import { requestCountsByBuyer, requestsOfBuyer } from "./requests";
import { tenderCountsByBuyer, tendersOfBuyer } from "./tenders";
import { balancesByOrg, walletOfOrg } from "./tokens";
import { ucode } from "./ucode";

type UnlockRow = { guid: string; organisation_id_data?: OrgRow | null; buyer_org_id?: string | null; user_name?: string | null; tokens?: number | null; created_at?: string | null };
type AppRow = {
  guid: string;
  full_name?: string | null;
  email?: string | null;
  category?: string | null;
  volume?: string | null;
  phone?: string | null;
  decided_at?: string | null;
  decided_by_name?: string | null;
  created_at?: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A person who was sent an invite link and has not set a password with it yet. */
const isInvited = (u: UserRow) => (Boolean(u.invite_nonce) || u.account_state === "new") && !u.activated_at; // as in passwords.ts

/** Invited: every person of the company still has to set a password. A company without people counts as active. */
const statusOf = (o: OrgRow, users: UserRow[]): BuyerStatus => (o.status === "blocked" ? "Blocked" : users.length && users.every(isInvited) ? "Invited" : "Active");

function toBuyer(o: OrgRow, users: UserRow[], counts: { opened: number; requests: number; tenders: number; tokens: number }): Buyer {
  const first = users[0];
  return {
    id: o.guid,
    code: o.code ?? "",
    name: o.name ?? "",
    country: o.country ?? "",
    city: o.city ?? "",
    status: statusOf(o, users),
    contact: first ? first.name || first.email || "" : "",
    users: users.length,
    ...counts,
    createdAt: iso(o.created_at),
    demo: o.demo === true,
  };
}

/** The company's people, the one who joined first at the top. */
const byJoining = (a: UserRow & { created_at?: string | null }, b: UserRow & { created_at?: string | null }) => (a.created_at ?? "").localeCompare(b.created_at ?? "");

/** Every buyer company, the newest first. */
export async function listBuyers(): Promise<Buyer[]> {
  const [orgs, users, unlocks, requests, tenders, tokens] = await Promise.all([
    ucode.listAll<OrgRow>("organisation", { kind: ["buyer"] }),
    ucode.listAll<UserRow & { created_at?: string | null }>(LOGIN_TABLE),
    ucode.listAll<UnlockRow>("factory_unlock"),
    requestCountsByBuyer(),
    tenderCountsByBuyer(),
    balancesByOrg(),
  ]);
  const opened = new Map<string, number>();
  for (const u of unlocks) if (u.buyer_org_id) opened.set(u.buyer_org_id, (opened.get(u.buyer_org_id) ?? 0) + 1);
  return orgs
    .map((o) =>
      toBuyer(
        o,
        users.filter((u) => u.organisation_id === o.guid).sort(byJoining),
        { opened: opened.get(o.guid) ?? 0, requests: requests.get(o.guid) ?? 0, tenders: tenders.get(o.guid) ?? 0, tokens: tokens.get(o.guid) ?? 0 }
      )
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** A buyer company by its public code (B-2001) or its id. */
export async function getBuyerRow(codeOrId: string): Promise<OrgRow | null> {
  if (!codeOrId) return null;
  const byCode = (await ucode.list<OrgRow>("organisation", { code: [codeOrId], kind: ["buyer"] }, 1))[0];
  if (byCode) return byCode;
  // Not a code: try it as an id (ucode rejects a filter on `guid` that is not a UUID).
  if (!UUID.test(codeOrId)) return null;
  const byId = (await ucode.list<OrgRow>("organisation", { guid: [codeOrId] }, 1))[0];
  return byId?.kind === "buyer" ? byId : null;
}

export async function getBuyer(codeOrId: string): Promise<BuyerDetails> {
  const org = await getBuyerRow(codeOrId);
  if (!org) throw notFound();
  const [userRows, unlocks, requests, tenders, wallet, applications, changes] = await Promise.all([
    ucode.list<UserRow & { created_at?: string | null }>(LOGIN_TABLE, { organisation_id: [org.guid] }, 100),
    ucode.listAll<UnlockRow>("factory_unlock", { buyer_org_id: [org.guid] }),
    requestsOfBuyer(org.guid),
    tendersOfBuyer(org.guid),
    walletOfOrg(org),
    ucode.list<AppRow>("waitlist", { organisation_id: [org.guid] }, 1),
    changesOfOrg(org.guid),
  ]);
  userRows.sort(byJoining);

  // Only what staff need: never the password hash or the invite key.
  const users: BuyerUser[] = userRows.map((u) => ({ id: u.guid, name: u.name ?? "", email: u.email ?? "", position: u.position ?? "", manager: u.company_role === "admin", state: isInvited(u) ? "invited" : "active" }));
  const opened: OpenedPassport[] = unlocks
    .map((u) => ({ factory: { code: u.organisation_id_data?.code ?? "", name: u.organisation_id_data?.name ?? "" }, by: u.user_name ?? "", tokens: typeof u.tokens === "number" ? u.tokens : 0, at: iso(u.created_at) }))
    .sort((a, b) => b.at.localeCompare(a.at));
  const a = applications[0];
  const application: BuyerApplication | null = a
    ? { id: a.guid, name: a.full_name ?? "", email: a.email ?? "", category: a.category ?? "", volume: a.volume ?? "", phone: a.phone ?? "", createdAt: iso(a.created_at), decidedAt: iso(a.decided_at), decidedBy: a.decided_by_name ?? "" }
    : null;

  return {
    buyer: toBuyer(org, userRows, { opened: opened.length, requests: requests.length, tenders: tenders.length, tokens: wallet.balance }),
    profile: toProfile(org),
    changes,
    block: org.status === "blocked" ? { at: iso(org.blocked_at), by: org.blocked_by_name ?? "", reason: org.block_reason ?? "" } : null,
    application,
    users,
    opened,
    requests,
    tenders,
    wallet,
  };
}

/**
 * Staff block a buyer company, with a reason other staff read, or let it back
 * in. Blocking again replaces the reason.
 */
export async function setBuyerBlocked(org: OrgRow, blocked: boolean, me: Me, reason: string): Promise<void> {
  if (!blocked) return ucode.update("organisation", org.guid, { status: "active" });
  if (!reason) throw fail("reason_required");
  await ucode.update("organisation", org.guid, { status: "blocked", blocked_at: new Date().toISOString(), blocked_by_name: me.user.name || me.user.email, block_reason: reason });
}
