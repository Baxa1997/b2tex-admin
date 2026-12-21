"use client";
/**
 * The token wallet of the signed-in user's company, from GET /api/tokens.
 * The Shell loads it once per page load (manufacturers and buyers). Whatever
 * changes the balance calls refreshWallet(), or setWallet() with the wallet a
 * write call answered with.
 *
 * The balance lives on the server (see server/tokens.ts); this only shows it.
 */
import { create } from "zustand";
import type { Wallet, WalletAnswer } from "@/data/tokens";

interface WalletState {
  /** null until the first answer. */
  wallet: Wallet | null;
  set: (wallet: Wallet) => void;
  refresh: () => Promise<void>;
}

export const useWallet = create<WalletState>()((set) => ({
  wallet: null,
  set: (wallet) => set({ wallet }),
  refresh: async () => {
    try {
      const res = await fetch("/api/tokens", { cache: "no-store" });
      const body = res.ok ? ((await res.json()) as Partial<WalletAnswer>) : null;
      if (body?.wallet) set({ wallet: body.wallet });
    } catch {
      // The server could not be reached: keep what is shown.
    }
  },
}));

export const refreshWallet = () => void useWallet.getState().refresh();
export const setWallet = (wallet: Wallet) => useWallet.getState().set(wallet);
