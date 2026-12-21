"use client";
/**
 * Platform audit log (who did what). Every moderator/admin mutation should call
 * addLog(user, action). Shown in Settings → Audit log.
 *
 * ucode: an `audit_log` table written by server-side actions.
 */
import { create } from "zustand";
import { dt } from "@/lib/format";
import seed from "@/data/seed/state.json";

export interface LogEntry {
  id: string;
  time: string;
  user: string;
  act: string;
  d: string;
}

interface LogState {
  entries: LogEntry[];
  add: (user: string, act: string) => void;
}

export const useLog = create<LogState>()((set) => ({
  entries: seed.log as LogEntry[],
  add: (user, act) =>
    set((s) => ({
      entries: [{ id: "LOG-" + (901 + s.entries.length), time: "Just now", user, act, d: dt(0) }, ...s.entries],
    })),
}));

/** Current staff member name used in log lines (the prototype's "Moderator Aziza"). */
export const ACTOR = { moderator: "Moderator Aziza", admin: "Admin Timur" } as const;

export const addLog = (user: string, act: string) => useLog.getState().add(user, act);
