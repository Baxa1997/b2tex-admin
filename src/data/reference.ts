/**
 * Shared reference data used across modules (regions, tiers, directions,
 * organisations, factories). Seed values come from the prototype dump in
 * ./seed; when ucode is connected these become API reads.
 */
import type { AdminFactory, Direction, Factory, MakerStatus, Organisation, RegionKey, Role, Tier, Tone } from "./types";
import F_SEED from "./seed/F.json";
import AMF_SEED from "./seed/AMF.json";
import REG_SEED from "./seed/REG.json";
import DISTRICTS_SEED from "./seed/DISTRICTS.json";
import CERTS_SEED from "./seed/CERTS.json";
import STAGES_SEED from "./seed/STAGES.json";
import ORGS_SEED from "./seed/ORGS.json";
import PERSON_SEED from "./seed/PERSON.json";

/** Region key -> [name, regional centre] */
export const REG = REG_SEED as Record<RegionKey, [string, string]>;
export const REGION_KEYS = Object.keys(REG) as RegionKey[];
export const DISTRICTS = DISTRICTS_SEED as Partial<Record<RegionKey, string[]>>;

export const TIER: Record<Tier, [string, string]> = {
  gr: ["Grey", "Capacity not confirmed"],
  tq: ["Turquoise", "Verified capacity"],
  em: ["Emerald", "Audited by B2Tex"],
};

/** Maker verification status -> passport tier */
export const TIER_OF_STATUS: Record<MakerStatus, Tier> = { basic: "gr", verified: "tq", audited: "em" };

export const DIRS: [Direction, string][] = [
  ["fabrics", "Fabrics and textiles"],
  ["mens", "Men's classic"],
  ["womens", "Women's classic"],
  ["basic", "Basic knitwear"],
  ["knit", "Knitted knitwear"],
  ["jeans", "Jeans"],
  ["home", "Bed linen"],
  ["terry", "Terry products"],
];
export const DIRN = Object.fromEntries(DIRS) as Record<Direction, string>;

/** Certificate types: [name, short code, number of factories holding it] */
export const CERTS = CERTS_SEED as [string, string, number][];

/** Production stages (v1 list): [name, what the factory reports] */
export const STAGES = STAGES_SEED as [string, string][];

/** Manufacturer organisations of the signed-in user (the prototype's org switcher). */
export const ORGS = ORGS_SEED as Organisation[];

/** Organisations the signed-in user can switch between, per panel. */
export const ORGS_BY_ROLE: Record<Role, Organisation[]> = {
  maker: ORGS,
  buyer: [
    { n: "Novatex Sp. z o.o.", av: "NV", sub: "Buyer · Warsaw, Poland" },
    { n: "Nordic Basics AB", av: "NB", sub: "Buyer · Borås, Sweden" },
  ],
  admin: [{ n: "B2Tex", av: "B2", sub: "Moderation workspace" }],
};

/** Signed-in person per panel: [name, position, initials] */
export const PERSON = PERSON_SEED as Record<Role, [string, string, string]>;

/** CSS colour per tone (timeline bars, calendar events). */
export const TONE: Record<Tone, string> = {
  ok: "var(--green)",
  wa: "var(--gold)",
  no: "var(--red)",
  nt: "var(--gr)",
  "": "var(--mint)",
};

/** Factories (14 sample manufacturers). */
export const FACTORIES = F_SEED as Factory[];
export const factoryById = (id: string) => FACTORIES.find((f) => f.id === id);

/** Admin manufacturers list: factories plus moderation status. */
export const ADMIN_FACTORIES = AMF_SEED as AdminFactory[];
