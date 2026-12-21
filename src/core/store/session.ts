"use client";
/**
 * Per-browser working state: the maker's verification status and the last view
 * of each panel. Persisted in localStorage. (Which factories a buyer has
 * opened and the token balance are kept on the server: see core/factory.ts and
 * ./wallet.)
 *
 * Who is signed in, and their organisation, come from ucode (see ./auth).
 * `mst` is copied from the organisation when the profile loads.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { MakerStatus, Role } from "@/data/types";
import { ORGS_BY_ROLE } from "@/data/reference";
import { useAuth } from "./auth";

interface SessionState {
  /** Selected organisation per panel (index into ORGS_BY_ROLE[role]). */
  orgs: Record<Role, number>;
  mst: MakerStatus;
  lastView: Partial<Record<Role, string>>;
  setOrg: (role: Role, i: number) => void;
  setMst: (m: MakerStatus) => void;
  setLastView: (role: Role, view: string) => void;
}

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      orgs: { maker: 0, buyer: 0, admin: 0 },
      mst: "audited",
      lastView: {},
      setOrg: (role, i) =>
        set((s) => ({
          orgs: { ...s.orgs, [role]: i },
          // switching manufacturer organisation also switches the passport status
          mst: role === "maker" ? (ORGS_BY_ROLE.maker[i]?.mst ?? s.mst) : s.mst,
        })),
      setMst: (m) => set({ mst: m }),
      setLastView: (role, view) => set((s) => ({ lastView: { ...s.lastView, [role]: view } })),
    }),
    // version 3: token balances moved to the server (older saved state is dropped)
    { name: "b2p-session", version: 3, migrate: () => ({}) as SessionState }
  )
);

const orgAt = (role: Role, i: number) => ORGS_BY_ROLE[role][i] ?? ORGS_BY_ROLE[role][0];

/**
 * The signed-in user's organisation (outside React). Falls back to the sample
 * organisations only before the profile has loaded.
 */
export const currentOrg = (role: Role) => useAuth.getState().org ?? orgAt(role, useSession.getState().orgs[role] ?? 0);

/** The signed-in user's organisation (in components; re-renders when it loads). */
export const useOrg = (role: Role) => {
  const org = useAuth((s) => s.org);
  const i = useSession((s) => s.orgs?.[role] ?? 0);
  return org ?? orgAt(role, i);
};
