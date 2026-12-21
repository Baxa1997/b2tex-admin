/**
 * Tokens: every company (manufacturer or buyer) has a wallet.
 *
 * The ledger. Each change of a balance is one row of the ucode table
 * `token_entry`, and a balance is the sum of the company's rows. Nothing keeps
 * a balance as a number of its own, so there is nothing to drift apart.
 *
 * No double spending. ucode has no transactions, so the portal does the work
 * of one itself:
 *  - everything that moves a company's tokens runs through `withWallet`, which
 *    lets one piece of work at a time touch a wallet (in this server process);
 *  - a charge is written and the balance is then read again: if it is below
 *    zero (another server spent at the same moment), the charge is removed;
 *  - a row that says what it is about (`ref`) is written once: a factory's
 *    passport is paid for once, a top-up is credited once, however often the
 *    request is repeated.
 *
 * How tokens go out: a buyer company opens a factory's passport
 * (factories.ts), an audited factory opens a Gold Base contact (gold.ts).
 * How tokens come in: the welcome bonus on approval, a top-up request that
 * B2Tex confirms once the payment has arrived (no payment provider is
 * connected yet), and corrections by B2Tex staff.
 */
import "server-only";
import { MAX_PENDING_TOPUPS, TOKEN_PACKS, WELCOME_BONUS, type AdminEntry, type AdminTokens, type AdminTopUp, type AdminWallet, type EntryKind, type TokenEntry, type TopUp, type TopUpStatus, type Wallet, type WalletOwner } from "@/data/tokens";
import type { Me } from "@/data/types";
import { HttpError, fail, int, notFound, oneOf, text } from "./api";
import { allow } from "./http";
import { iso, type OrgRow } from "./orgs";
import { ucode } from "./ucode";

type EntryRow = {
  guid: string;
  organisation_id?: string | null;
  amount?: number | null;
  kind?: string | null;
  ref?: string | null;
  subject?: string | null;
  note?: string | null;
  actor_id?: string | null;
  actor_name?: string | null;
  created_at?: string | null;
};

type TopUpRow = {
  guid: string;
  code?: string | null;
  organisation_id?: string | null;
  tokens?: number | null;
  price?: string | null;
  status?: string | null;
  requested_by_id?: string | null;
  requested_by_name?: string | null;
  decided_by_name?: string | null;
  decided_at?: string | null;
  created_at?: string | null;
};

const KINDS: EntryKind[] = ["welcome", "unlock", "contact", "topup", "adjust"];
const STATUSES: TopUpStatus[] = ["pending", "paid", "cancelled"];

const whole = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : 0);
const total = (rows: EntryRow[]) => rows.reduce((sum, r) => sum + whole(r.amount), 0);
const newestFirst = (a: { at?: string; createdAt?: string }, b: { at?: string; createdAt?: string }) => Date.parse(b.at ?? b.createdAt ?? "") - Date.parse(a.at ?? a.createdAt ?? "");
const actor = (me: Me) => ({ id: me.user.id, name: me.user.name || me.user.email });

/* ---------- one piece of work at a time per wallet ---------- */

/** What a new ledger row says. With `ref`, a row of the same kind about the same thing is written only once. */
interface NewEntry {
  kind: EntryKind;
  ref?: string;
  subject?: string;
  note?: string;
  actor?: { id: string; name: string };
}

/** The only way to move a company's tokens: it exists only inside `withWallet`. */
export interface WalletHandle {
  /** Adds tokens. With `ref`, does nothing when they were already added. */
  give(amount: number, entry: NewEntry): Promise<void>;
  /**
   * Takes tokens and resolves to the charge. Throws "not_enough_tokens" (with
   * the balance and the price) when the wallet is short. With `ref`, a thing
   * already paid for is not charged again.
   */
  take(amount: number, entry: NewEntry): Promise<{ guid: string }>;
  /** Removes a charge whose purchase did not go through. */
  undo(charge: { guid: string }): Promise<void>;
}

// Kept on `globalThis`, so every route of this server process shares one set of queues.
const store = globalThis as { __b2texWalletQueues?: Map<string, Promise<void>> };
const queues = (store.__b2texWalletQueues ??= new Map<string, Promise<void>>());

/**
 * Runs `work` for one company's wallet; work for the same wallet that arrives
 * meanwhile waits for it. Do not call it again from inside `work` for the same
 * company: it would wait for itself.
 */
export function withWallet<T>(orgId: string, work: (wallet: WalletHandle) => Promise<T>): Promise<T> {
  const run = (queues.get(orgId) ?? Promise.resolve()).then(() => work(handle(orgId)));
  const settled = run.then(
    () => undefined,
    () => undefined
  );
  queues.set(orgId, settled);
  void settled.then(() => {
    if (queues.get(orgId) === settled) queues.delete(orgId);
  });
  return run;
}

function handle(orgId: string): WalletHandle {
  const rows = () => ucode.listAll<EntryRow>("token_entry", { organisation_id: [orgId] });
  const write = (amount: number, e: NewEntry) =>
    ucode.create<EntryRow>("token_entry", { organisation_id: orgId, amount, kind: e.kind, ref: e.ref ?? "", subject: e.subject ?? "", note: e.note ?? "", actor_id: e.actor?.id ?? "", actor_name: e.actor?.name ?? "" });
  const same = (e: NewEntry) => (r: EntryRow) => Boolean(e.ref) && r.kind === e.kind && r.ref === e.ref;

  return {
    async give(amount, e) {
      if (!(amount > 0)) throw new Error("a credit must be above zero");
      if (e.ref && (await rows()).some(same(e))) return;
      await write(amount, e);
    },
    async take(amount, e) {
      if (!(amount > 0)) throw new Error("a charge must be above zero");
      const before = await rows();
      const paid = before.find(same(e));
      if (paid) return paid;
      const balance = total(before);
      if (balance < amount) throw fail("not_enough_tokens", 402, { balance, price: amount });
      const charge = await write(-amount, e);
      // Another server process may have spent at the same moment. The ledger never goes below zero.
      const after = total(await rows());
      if (after < 0) {
        await ucode.remove("token_entry", charge.guid);
        throw fail("not_enough_tokens", 402, { balance: after + amount, price: amount });
      }
      return charge;
    },
    undo: (charge) => ucode.remove("token_entry", charge.guid),
  };
}

/* ---------- a company's own wallet ---------- */

/** The signed-in user's company, when it is one that has a wallet. */
function ownOrg(me: Me): string {
  if ((me.role !== "maker" && me.role !== "buyer") || !me.org) throw fail("forbidden", 403);
  return me.org.id;
}

function toEntry(r: EntryRow, forStaff: boolean): TokenEntry {
  const kind = KINDS.find((k) => k === r.kind) ?? "adjust";
  return {
    id: r.guid,
    amount: whole(r.amount),
    kind,
    subject: r.subject ?? "",
    note: r.note ?? "",
    // A company is told which of its own people spent. Who at B2Tex credited or corrected stays with B2Tex.
    by: forStaff || kind === "unlock" || kind === "contact" ? (r.actor_name ?? "") : "",
    at: iso(r.created_at),
  };
}

function toTopUp(r: TopUpRow): TopUp {
  return {
    code: r.code ?? "",
    tokens: whole(r.tokens),
    price: r.price ?? "",
    status: STATUSES.find((s) => s === r.status) ?? "pending",
    requestedBy: r.requested_by_name ?? "",
    createdAt: iso(r.created_at),
    decidedAt: iso(r.decided_at),
  };
}

export async function getWallet(me: Me): Promise<Wallet> {
  const orgId = ownOrg(me);
  const [entries, topUps] = await Promise.all([ucode.listAll<EntryRow>("token_entry", { organisation_id: [orgId] }), ucode.listAll<TopUpRow>("token_topup", { organisation_id: [orgId] })]);
  return {
    balance: total(entries),
    entries: entries.map((r) => toEntry(r, false)).sort(newestFirst),
    topUps: topUps.map(toTopUp).sort(newestFirst),
  };
}

/** The welcome bonus of a new company. Given once, however often this is called. */
export async function grantWelcome(orgId: string): Promise<void> {
  await withWallet(orgId, (w) => w.give(WELCOME_BONUS, { kind: "welcome", ref: "welcome", actor: { id: "", name: "B2Tex" } }));
}

/** A company asks for one of the packs. The tokens come when B2Tex confirms the payment. */
export async function requestTopUp(me: Me, tokens: unknown): Promise<Wallet> {
  const orgId = ownOrg(me);
  // A manufacturer spends tokens only in the Gold Base, which opens with the audit: until then it is sold none.
  if (me.role === "maker" && me.org?.makerStatus !== "audited") throw fail("audit_required", 403);
  const pack = TOKEN_PACKS.find((p) => p.tokens === tokens);
  if (!pack) throw fail("invalid_pack");
  if (!allow("topup:" + orgId, 10, 10 * 60_000)) throw fail("rate_limited", 429);
  await withWallet(orgId, async () => {
    const waiting = await ucode.list<TopUpRow>("token_topup", { organisation_id: [orgId], status: ["pending"] }, MAX_PENDING_TOPUPS + 1);
    if (waiting.length >= MAX_PENDING_TOPUPS) throw fail("too_many_topups", 409);
    await ucode.create("token_topup", { organisation_id: orgId, tokens: pack.tokens, price: pack.price, status: "pending", requested_by_id: me.user.id, requested_by_name: me.user.name || me.user.email });
  });
  return getWallet(me);
}

const topUpByCode = async (code: string) => (code ? (await ucode.list<TopUpRow>("token_topup", { code: [code] }, 1))[0] : undefined);

/** Confirms the payment of a waiting top-up (the tokens are added) or cancels it. */
async function decide(found: TopUpRow, to: "paid" | "cancelled", me: Me): Promise<void> {
  const orgId = found.organisation_id ?? "";
  if (!orgId) throw notFound();
  await withWallet(orgId, async (w) => {
    // Read again inside the queue: someone may have decided it a moment ago.
    const row = (await ucode.list<TopUpRow>("token_topup", { guid: [found.guid] }, 1))[0];
    if (!row || row.status !== "pending") throw fail("request_closed", 409);
    if (to === "paid") {
      // The credit says which top-up it is for, so repeating this after a failure adds nothing twice.
      await w.give(whole(row.tokens), { kind: "topup", ref: row.guid, subject: row.code ?? "", note: row.price ?? "", actor: actor(me) });
    }
    await ucode.update("token_topup", row.guid, { status: to, decided_by_name: me.user.name || me.user.email, decided_at: new Date().toISOString() });
  });
}

/** A company withdraws its own request while it still waits. */
export async function cancelTopUp(me: Me, code: unknown): Promise<Wallet> {
  const orgId = ownOrg(me);
  const row = await topUpByCode(text(code, 20));
  // Another company's request does not exist for this one.
  if (!row || row.organisation_id !== orgId) throw notFound();
  await decide(row, "cancelled", me);
  return getWallet(me);
}

/* ---------- B2Tex staff ---------- */

const toOwner = (o: OrgRow): WalletOwner => ({ code: o.code ?? "", name: o.name ?? "", kind: o.kind === "buyer" ? "buyer" : "maker" });

/** Every wallet, the whole ledger and every top-up request. */
export async function adminTokens(): Promise<AdminTokens> {
  const [orgs, entryRows, topUpRows] = await Promise.all([
    ucode.listAll<OrgRow>("organisation", { kind: ["maker", "buyer"] }),
    ucode.listAll<EntryRow>("token_entry"),
    ucode.listAll<TopUpRow>("token_topup"),
  ]);
  const owners = new Map(orgs.map((o) => [o.guid, toOwner(o)]));

  const sums = new Map<string, { credited: number; debited: number; lastAt: string }>();
  const entries: AdminEntry[] = [];
  for (const r of entryRows) {
    const org = owners.get(r.organisation_id ?? "");
    if (!org) continue; // a row of a company that no longer exists
    const entry = toEntry(r, true);
    entries.push({ ...entry, org });
    const s = sums.get(r.organisation_id ?? "") ?? { credited: 0, debited: 0, lastAt: "" };
    if (entry.amount > 0) s.credited += entry.amount;
    else s.debited -= entry.amount;
    if (!s.lastAt || Date.parse(entry.at) > Date.parse(s.lastAt)) s.lastAt = entry.at;
    sums.set(r.organisation_id ?? "", s);
  }

  const wallets: AdminWallet[] = orgs
    .map((o) => {
      const s = sums.get(o.guid) ?? { credited: 0, debited: 0, lastAt: "" };
      return { org: toOwner(o), balance: s.credited - s.debited, ...s };
    })
    .sort((a, b) => a.org.name.localeCompare(b.org.name));

  const topUps: AdminTopUp[] = topUpRows.flatMap((r) => {
    const org = owners.get(r.organisation_id ?? "");
    return org ? [{ ...toTopUp(r), org, decidedBy: r.decided_by_name ?? "" }] : [];
  });

  return { wallets, entries: entries.sort(newestFirst), topUps: topUps.sort(newestFirst) };
}

/**
 * B2Tex adds tokens to a company's wallet or takes some back, with a reason the
 * company reads in its history. { org: "<company code>", type: "credit" | "debit", tokens, reason }
 */
export async function adjustBalance(me: Me, body: Record<string, unknown>): Promise<void> {
  const type = oneOf(body.type, ["credit", "debit"] as const);
  const tokens = int(body.tokens, 1, 100_000);
  const reason = text(body.reason, 200);
  if (!type) throw fail("invalid_action");
  if (tokens === null) throw fail("invalid_tokens");
  if (!reason) throw fail("reason_required");
  const code = text(body.org, 20);
  const org = code ? (await ucode.list<OrgRow>("organisation", { code: [code], kind: ["maker", "buyer"] }, 1))[0] : undefined;
  if (!org) throw notFound();

  await withWallet(org.guid, async (w) => {
    const entry = { kind: "adjust" as const, note: reason, actor: actor(me) };
    if (type === "credit") return w.give(tokens, entry);
    try {
      await w.take(tokens, entry);
    } catch (e) {
      // For staff this is not "top up": the wallet simply holds less than they want to take.
      if (e instanceof HttpError && e.code === "not_enough_tokens") throw fail("balance_too_low", 409, e.info);
      throw e;
    }
  });
}

/** B2Tex confirms that a top-up was paid, or cancels it. With `orgId`, only a top-up of that company is found. */
export async function decideTopUp(me: Me, code: unknown, to: "paid" | "cancelled", orgId?: string): Promise<void> {
  const row = await topUpByCode(text(code, 20));
  if (!row || (orgId !== undefined && row.organisation_id !== orgId)) throw notFound();
  await decide(row, to, me);
}

/** Every company's balance, by company id. A company without rows is not in the map. */
export async function balancesByOrg(): Promise<Map<string, number>> {
  const sums = new Map<string, number>();
  for (const r of await ucode.listAll<EntryRow>("token_entry")) {
    const id = r.organisation_id ?? "";
    if (id) sums.set(id, (sums.get(id) ?? 0) + whole(r.amount));
  }
  return sums;
}

/** One company's wallet as B2Tex staff see it: totals, every row with who did it, and its top-up requests. */
export async function walletOfOrg(org: OrgRow): Promise<{ balance: number; credited: number; debited: number; entries: AdminEntry[]; topUps: AdminTopUp[] }> {
  const [entryRows, topUpRows] = await Promise.all([ucode.listAll<EntryRow>("token_entry", { organisation_id: [org.guid] }), ucode.listAll<TopUpRow>("token_topup", { organisation_id: [org.guid] })]);
  const owner = toOwner(org);
  const entries = entryRows.map((r) => ({ ...toEntry(r, true), org: owner })).sort(newestFirst);
  const credited = entries.reduce((a, e) => a + (e.amount > 0 ? e.amount : 0), 0);
  const debited = entries.reduce((a, e) => a + (e.amount < 0 ? -e.amount : 0), 0);
  return { balance: credited - debited, credited, debited, entries, topUps: topUpRows.map((r) => ({ ...toTopUp(r), org: owner, decidedBy: r.decided_by_name ?? "" })).sort(newestFirst) };
}
