"use client";
/**
 * Client-side state of the tenders module. Tenders and the specification
 * templates come from the server (/api/tenders, /api/tenders/templates, see
 * @/data/tenders); kept here is the draft of the "new tender" form, while the
 * buyer moves between its three steps. It is saved in this browser, so a
 * reload does not lose it; the files picked for it are not (a browser cannot
 * keep them) and are picked again.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { BUYER_ROLES, toLocalInput } from "@/data/tenders";
import type { TzConditions, TzDraft } from "./types";

/** A week from now at 18:00, Tashkent time: the deadline a new draft starts with. */
const defaultDeadline = () => toLocalInput(new Date(Date.now() + 7 * 86_400_000).toISOString()).slice(0, 10) + "T18:00";

/** An empty draft. */
export const tzNew = (owner = ""): TzDraft => ({
  owner,
  tpl: "",
  tv: 0,
  v: {},
  c: {},
  extra: "",
  saved: "",
  c3: {
    qty: "",
    price: "",
    dl: defaultDeadline(),
    inco: "DAP",
    country: "Uzbekistan",
    place: "",
    map: "",
    std: {},
    cert: "",
    pay: "30/70",
    payDays: "",
    payOther: "",
    smpSend: 0,
    smpAddr: "",
    smpMeet: 0,
    smpDl: "",
    smpType: {},
    role: BUYER_ROLES[0][0],
  },
});

interface TendersState {
  /** The draft of the "new tender" form. */
  tz: TzDraft;
  /** Files picked for the draft, by slot (see TENDER_SLOTS). Not saved with it. */
  files: Record<string, File | null>;
  /** Category search on step 1. */
  tzq: string;

  /* the form */
  /** Makes the draft this user's: a draft left by someone else on this browser is dropped. */
  claimDraft: (owner: string) => void;
  setTzq: (q: string) => void;
  /** Starts the specification for a category; `version` is the template's, as loaded. */
  pickTemplate: (id: string, version: number) => void;
  /** The buyer has looked the specification over against the template as it is now. */
  setTemplateVersion: (version: number) => void;
  setSpecValue: (k: string, v: string) => void;
  setSpecCheck: (k: string, on: boolean) => void;
  setExtra: (v: string) => void;
  setCond: <K extends keyof TzConditions>(k: K, v: TzConditions[K]) => void;
  toggleCondSet: (field: "std" | "smpType", k: string) => void;
  setFile: (slot: string, file: File | null) => void;
  saveDraft: () => void;
  resetDraft: () => void;
}

export const useTenders = create<TendersState>()(
  persist(
    (set, get) => {
      return {
        tz: tzNew(),
        files: {},
        tzq: "",

        claimDraft: (owner) => {
          if (get().tz.owner !== owner) set({ tz: tzNew(owner), files: {} });
        },
        setTzq: (q) => set({ tzq: q }),
        pickTemplate: (id, version) =>
          set((s) => {
            if (s.tz.tpl === id) return s;
            // Another category has other fields: the specification starts again, the terms stay.
            return { tz: { ...tzNew(s.tz.owner), tpl: id, tv: version, c3: s.tz.c3 }, files: {} };
          }),
        setTemplateVersion: (version) => set((s) => ({ tz: { ...s.tz, tv: version } })),
        setSpecValue: (k, v) => set((s) => ({ tz: { ...s.tz, v: { ...s.tz.v, [k]: v } } })),
        setSpecCheck: (k, on) => set((s) => ({ tz: { ...s.tz, c: { ...s.tz.c, [k]: on } } })),
        setExtra: (v) => set((s) => ({ tz: { ...s.tz, extra: v } })),
        setCond: (k, v) => set((s) => ({ tz: { ...s.tz, c3: { ...s.tz.c3, [k]: v } } })),
        toggleCondSet: (field, k) =>
          set((s) => {
            const cur = s.tz.c3[field];
            return { tz: { ...s.tz, c3: { ...s.tz.c3, [field]: { ...cur, [k]: !cur[k] } } } };
          }),
        setFile: (slot, file) => set((s) => ({ files: { ...s.files, [slot]: file } })),
        saveDraft: () => set((s) => ({ tz: { ...s.tz, saved: new Date().toTimeString().slice(0, 5) } })),
        resetDraft: () => set((s) => ({ tz: tzNew(s.tz.owner), files: {} })),
      };
    },
    // Only the draft is kept in the browser.
    { name: "b2p-tender-draft", version: 1, partialize: (s) => ({ tz: s.tz }), migrate: () => ({}) as TendersState }
  )
);
