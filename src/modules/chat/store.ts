"use client";
/**
 * Omnichannel support inbox (the prototype's INBOX + S.chsrc): conversations
 * that arrive from Telegram, WhatsApp and email, with status and unread count.
 *
 * ucode: `inbox_threads` and `inbox_messages` tables, filled by the channel
 * integrations (Settings → Integrations); the browser polls for new messages.
 */
import { create } from "zustand";
import { ACTOR, addLog } from "@/core/store/log";
import INBOX_SEED from "@/data/seed/INBOX.json";
import SRC_SEED from "@/data/seed/SRC.json";

export type SourceKey = "tg" | "wa" | "em";
export type SourceFilter = "all" | SourceKey;

export interface InboxMessage {
  /** Sent by the moderator. */
  me: boolean;
  /** Day offset from today (0 today, -1 yesterday, ...). */
  d: number;
  /** "HH:MM" */
  tm: string;
  t: string;
}

export interface InboxThread {
  id: string;
  /** Contact name */
  n: string;
  org: string;
  role: string;
  src: SourceKey;
  /** Handle, phone or email in the channel */
  h: string;
  /** Waiting for support | Active | Flagged | Closed */
  st: string;
  c: string;
  /** Unread messages */
  un: number;
  m: InboxMessage[];
}

/** Channel: [name, brand colour, SVG path markup] */
export const SRC = SRC_SEED as Record<SourceKey, [string, string, string]>;
export const SOURCE_KEYS = Object.keys(SRC) as SourceKey[];

const toneOf = (st: string) => (st === "Flagged" ? "no" : st === "Closed" ? "nt" : "ok");

interface InboxState {
  threads: InboxThread[];
  src: SourceFilter;
  setSrc: (s: SourceFilter) => void;
  /** Sends a reply through the thread's channel; a waiting thread becomes Active. */
  send: (id: string, text: string) => void;
  /** Sets the thread status (Flagged / Closed / Active) and writes the audit log. */
  setStatus: (id: string, st: string) => void;
  markRead: (id: string) => void;
}

export const useInbox = create<InboxState>()((set, get) => ({
  threads: INBOX_SEED as InboxThread[],
  src: "all",
  setSrc: (src) => set({ src }),
  send: (id, text) =>
    // ucode: POST /v2/items/inbox_messages (thread_id, text) → delivered by the channel integration
    set((s) => ({
      threads: s.threads.map((x) =>
        x.id !== id
          ? x
          : {
              ...x,
              m: [...x.m, { me: true, d: 0, tm: "09:" + String(45 + (x.m.length % 14)).padStart(2, "0"), t: text }],
              ...(x.st === "Waiting for support" ? { st: "Active", c: "ok" } : {}),
            }
      ),
    })),
  setStatus: (id, st) => {
    const x = get().threads.find((t) => t.id === id);
    if (!x) return;
    // ucode: PATCH /v2/items/inbox_threads/{id} (status)
    set((s) => ({ threads: s.threads.map((t) => (t.id === id ? { ...t, st, c: toneOf(st) } : t)) }));
    addLog(ACTOR.moderator, `Set chat ${x.id} with ${x.org} to ${st}`);
  },
  markRead: (id) =>
    // ucode: PATCH /v2/items/inbox_threads/{id} (unread = 0)
    set((s) => ({ threads: s.threads.map((t) => (t.id === id && t.un ? { ...t, un: 0 } : t)) })),
}));
