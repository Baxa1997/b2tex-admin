"use client";
/**
 * Live numbers for the menu badges: the requests, the tenders, what on its
 * orders waits for the user (GET /api/requests/unread, GET /api/tenders/waiting,
 * GET /api/orders/waiting), the people who wait for a password link (for a
 * company's administrator GET /api/team/waiting, for B2Tex staff
 * GET /api/admin/passwords/waiting) and the certificates that wait: for staff
 * the ones to check, for a factory its own to correct or renew
 * (GET /api/certificates/waiting), and for staff the stand requests of
 * manufacturers on partner events (GET /api/exhibitions/waiting) and the
 * applications from the website that wait for a decision
 * (GET /api/admin/waitlist/waiting). The Sidebar loads them and asks again
 * once a minute; a screen that changes one calls refreshCounts().
 *
 * The other badges in core/nav.ts are sample numbers of screens that still run
 * on sample data.
 */
import { create } from "zustand";
import { useAuth } from "./auth";

interface CountsState {
  /** null until the first answer. */
  requests: number | null;
  tenders: number | null;
  orders: number | null;
  /** People who asked for a new password and wait for a link. */
  passwords: number | null;
  /** Certificates that wait for this user (never a buyer). */
  certificates: number | null;
  /** Stand requests that wait for a B2Tex manager (staff only). */
  stands: number | null;
  /** Applications from the website that wait for a decision (staff only). */
  waitlist: number | null;
  refresh: () => Promise<void>;
}

/** The count a route answers with; 0 when the user is not signed in; undefined when the server could not be reached. */
async function count(path: string): Promise<number | undefined> {
  try {
    const res = await fetch(path, { cache: "no-store" });
    // Not signed in: nothing waits. (A factory whose section is still closed gets 0 from the server.)
    const body = res.ok ? ((await res.json()) as { count?: unknown }) : null;
    return typeof body?.count === "number" ? body.count : 0;
  } catch {
    return undefined; // keep the last number
  }
}

export const useCounts = create<CountsState>()((set) => ({
  requests: null,
  tenders: null,
  orders: null,
  passwords: null,
  certificates: null,
  stands: null,
  waitlist: null,
  refresh: async () => {
    const me = useAuth.getState().me;
    // Only someone who can answer a password request is told about them.
    const people = me?.role === "admin" ? count("/api/admin/passwords/waiting") : me?.user.manager ? count("/api/team/waiting") : Promise.resolve(0);
    // A buyer's "Certificate base" is not a list of things to do.
    const certs = me && me.role !== "buyer" ? count("/api/certificates/waiting") : Promise.resolve(0);
    const asked = me?.role === "admin" ? count("/api/exhibitions/waiting") : Promise.resolve(0);
    const applied = me?.role === "admin" ? count("/api/admin/waitlist/waiting") : Promise.resolve(0);
    const [requests, tenders, orders, passwords, certificates, stands, waitlist] = await Promise.all([count("/api/requests/unread"), count("/api/tenders/waiting"), count("/api/orders/waiting"), people, certs, asked, applied]);
    set((s) => ({ requests: requests ?? s.requests, tenders: tenders ?? s.tenders, orders: orders ?? s.orders, passwords: passwords ?? s.passwords, certificates: certificates ?? s.certificates, stands: stands ?? s.stands, waitlist: waitlist ?? s.waitlist }));
  },
}));

export const refreshCounts = () => void useCounts.getState().refresh();
