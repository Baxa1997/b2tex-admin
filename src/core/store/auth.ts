"use client";
/**
 * The signed-in user and their organisation, loaded from /api/auth/me.
 * The Shell loads it once per page load; read it with useAuth((s) => s.me).
 * Not persisted: the session itself lives in an httpOnly cookie.
 */
import { create } from "zustand";
import type { Me, Organisation, Role } from "@/data/types";
import { ORGS_BY_ROLE, PERSON, TIER, TIER_OF_STATUS } from "@/data/reference";

/** "Malika Saidova" -> "MS"; a single word gives its first two characters ("B2Tex" -> "B2"). */
export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  return (words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[1][0]).toUpperCase();
}

/** The organisation in the shape the UI kit uses (name, avatar letters, subtitle, passport status). */
function toOrganisation(me: Me): Organisation {
  const o = me.org;
  // Staff without an organisation work in the B2Tex workspace.
  if (!o) return me.role === "admin" ? ORGS_BY_ROLE.admin[0] : { n: me.user.name, av: initials(me.user.name), sub: "" };
  const place = [o.city, o.country].filter(Boolean).join(", ");
  if (me.role === "maker") {
    const mst = o.makerStatus ?? "basic";
    return { n: o.name, av: initials(o.name), sub: [o.city, `${TIER[TIER_OF_STATUS[mst]][0]} passport`].filter(Boolean).join(" · "), mst };
  }
  if (me.role === "buyer") return { n: o.name, av: initials(o.name), sub: ["Buyer", place].filter(Boolean).join(" · ") };
  return { n: o.name, av: initials(o.name), sub: "Moderation workspace" };
}

interface AuthState {
  /** loading: asking the server; ready: signed in; signed_out: no session; error: server unreachable */
  status: "loading" | "ready" | "signed_out" | "error";
  me: Me | null;
  /** The user's organisation; null until loaded. */
  org: Organisation | null;
  load: () => Promise<void>;
  signOut: () => Promise<void>;
}

export const useAuth = create<AuthState>()((set) => ({
  status: "loading",
  me: null,
  org: null,
  load: async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.status === 401) return set({ status: "signed_out", me: null, org: null });
      if (!res.ok) return set({ status: "error" });
      const { me } = (await res.json()) as { me: Me };
      set({ status: "ready", me, org: toOrganisation(me) });
    } catch {
      set({ status: "error" });
    }
  },
  signOut: async () => {
    // Leave even if the request fails: the login page is reachable either way.
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    window.location.assign("/login");
  },
}));

/** Name of the signed-in user (outside React), for activity lines. */
export const currentUserName = (role: Role) => useAuth.getState().me?.user.name || PERSON[role][0];
