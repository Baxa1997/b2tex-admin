/**
 * A company's own people (Users & roles): what /api/team returns and takes.
 * Shared by the server and the screens of the manufacturer's and the buyer's
 * panels.
 *
 * Two roles, fixed. An administrator invites and removes the company's people
 * and sets their roles; a buyer company's profile is also theirs to change.
 * A member works in every section of the panel. The company's first person is
 * its administrator, and a company always has one.
 */
import type { Tone } from "./types";

export const TEAM_ROLES = ["admin", "member"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];
export const TEAM_ROLE_NAME: Record<TeamRole, string> = { admin: "Administrator", member: "Member" };

/** invited: has an account and has not set a password yet. */
export type TeamState = "active" | "invited";
export const TEAM_STATE: Record<TeamState, [string, Tone]> = { active: ["Active", "ok"], invited: ["Invited", "wa"] };

export interface TeamUser {
  id: string;
  name: string;
  email: string;
  position: string;
  role: TeamRole;
  state: TeamState;
  /** When the person's account was made. */
  joinedAt: string;
  /** Who of the company invited them ("" for the company's first person). */
  invitedBy: string;
  /** The signed-in person themselves. */
  you: boolean;
  /** The person asked for a new password on the sign-in page and waits for a link. Only administrators are told. */
  asked: boolean;
}

/** GET /api/team, and the answer to every change. */
export interface TeamDetails {
  /** The one who joined first at the top. */
  users: TeamUser[];
  /** Whether the asker is an administrator of the company. */
  canManage: boolean;
  /** The most people a company can have. */
  limit: number;
}

/**
 * What an invite or a password link answers with: the address to send to the
 * person, or null when their email already had a ucode account (they sign in
 * with the password they have). `reset`: the link sets a new password for a
 * person who had one, and the old one works until then.
 */
export interface TeamInvite {
  email: string;
  name: string;
  url: string | null;
  reset?: boolean;
  /** The portal emailed the person (email is set up and the letter was accepted). */
  mailed?: boolean;
}

/** A person who waits for a password link, as B2Tex staff see them (GET /api/admin/passwords). */
export interface PasswordRequest {
  id: string;
  name: string;
  email: string;
  /** The panel the person signs in to. */
  panel: "maker" | "buyer" | "admin" | null;
  company: { name: string; code: string; kind: string } | null;
  askedAt: string;
  /** The person has not set a first password yet: the link is their invite. */
  invited: boolean;
}

export const TEAM_RULES = {
  maxUsers: 30,
  nameMax: 100,
  positionMax: 100,
};
