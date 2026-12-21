"use client";
/**
 * In-app chat threads keyed by thread id (e.g. "req-1" per request, "stage"
 * for the production order, "stock" for Stock Place deals, "help" for support).
 *
 * ucode: a `messages` table (thread_id, author_role, author_id, text, created_at);
 * the browser polls for new messages (ucode has no browser realtime).
 */
import { create } from "zustand";
import type { ChatMessage } from "@/data/types";
import seed from "@/data/seed/state.json";

interface ChatState {
  threads: Record<string, ChatMessage[]>;
  send: (thread: string, msg: ChatMessage) => void;
}

export const useChats = create<ChatState>()((set) => ({
  threads: seed.chats as Record<string, ChatMessage[]>,
  send: (thread, msg) => set((s) => ({ threads: { ...s.threads, [thread]: [...(s.threads[thread] || []), msg] } })),
}));

export const sendChat = (thread: string, msg: ChatMessage) => useChats.getState().send(thread, msg);
