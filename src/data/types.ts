/** Shared domain types. Module-specific types live next to their module. */

export type Role = "maker" | "buyer" | "admin";
export const ROLES: Role[] = ["maker", "buyer", "admin"];
export const isRole = (r: string): r is Role => (ROLES as string[]).includes(r);

/** Visual tone used by pills, timeline bars and calendar events. */
export type Tone = "" | "ok" | "wa" | "no" | "nt";

/** Factory passport colour: grey (declared), turquoise (verified capacity), emerald (audited). */
export type Tier = "gr" | "tq" | "em";

/** Maker verification status, drives which sections are unlocked. */
export type MakerStatus = "basic" | "verified" | "audited";

export type RegionKey =
  | "karakalpakstan"
  | "khorezm"
  | "navoi"
  | "bukhara"
  | "samarkand"
  | "kashkadarya"
  | "surkhandarya"
  | "jizzakh"
  | "sirdaryo"
  | "tashkent"
  | "namangan"
  | "andijan"
  | "fergana";

export type Direction = "fabrics" | "mens" | "womens" | "basic" | "knit" | "jeans" | "home" | "terry";

export interface Factory {
  id: string;
  name: string;
  reg: RegionKey;
  dist: string;
  dir: Direction;
  tier: Tier;
  rate: number;
  rev: number;
  cap: string;
  moq: string;
  lead: string;
  emp: number;
  yr: number;
  certs: string[];
  exp: string[];
  ontime: number;
  rep: number;
  req: number;
}

/** Admin view of a manufacturer: factory + moderation status. */
export interface AdminFactory extends Factory {
  /** Admin status: Basic registration | Checkup requested | Verified | Audited | Blocked */
  ast: string;
  d: string;
  d0: string;
}

export interface Organisation {
  n: string;
  av: string;
  sub: string;
  /** Verification status (manufacturer organisations only). */
  mst?: MakerStatus;
}

/** The signed-in user and their organisation, as returned by GET /api/auth/me. */
export interface Me {
  /** The panel this user may open. */
  role: Role;
  /** `manager`: an administrator of their own company, who invites and removes its people (always false for B2Tex staff). */
  user: { id: string; name: string; email: string; position: string; manager: boolean };
  org: { id: string; name: string; kind: string; country: string; city: string; makerStatus: MakerStatus | null } | null;
  /** A buyer: codes of the factories whose passports the company has opened. Only from /api/auth/me. */
  unlocked?: string[];
}

export interface ChatMessage {
  /** 'sys' system line, 'b' buyer, 'm' manufacturer / moderator */
  s: "sys" | "b" | "m";
  t: string;
}
