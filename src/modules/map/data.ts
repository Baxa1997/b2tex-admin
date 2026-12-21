/**
 * Production map data: region outlines and pins (uz-map.json), city
 * coordinates (GEO), and the placing of factories on the map. Port of the
 * prototype's GEO / prj / placeXY / rbox / PPT.
 *
 * The factories themselves come from the backend (GET /api/factories).
 */
import MAP_SEED from "@/data/uz-map.json";
import GEO_SEED from "@/data/seed/GEO.json";
import PPT_SEED from "@/data/seed/PPT.json";
import { factoryName, type FactorySummary } from "@/data/factories";
import { TIER_OF_STATUS } from "@/data/reference";
import type { Direction, RegionKey, Tier } from "@/data/types";
import { hsh } from "@/lib/format";

/** [x0, y0, x1, y1] in map units. */
export type Box = [number, number, number, number];
/** SVG view box [x, y, width, height]. */
export type ViewBox = [number, number, number, number];
type Point = [number, number];

export const MAP = MAP_SEED as unknown as { W: number; H: number; paths: Record<string, string>; pins: Record<string, Point> };

/** City / district -> [latitude, longitude]. */
const GEO = GEO_SEED as unknown as Record<string, Point>;

/** Passport colour -> [badge, name, status, explanation]. */
export const PPT = PPT_SEED as unknown as Record<Tier, [string, string, string, string]>;

export const TIERS: Tier[] = ["gr", "tq", "em"];

/** Whole country. */
export const FULLB: Box = [0, 0, MAP.W, MAP.H];

/** Region label offsets on level 1 (keeps the Fergana valley labels apart). */
export const LABEL_OFFSET: Record<string, Point> = {
  namangan: [-30, -6],
  andijan: [30, -4],
  fergana: [4, 16],
  tashkent: [-6, -8],
  sirdaryo: [-8, 10],
  jizzakh: [-14, 4],
};

/** Latitude/longitude -> map units. */
export const prj = ([la, lo]: Point): Point => [211 + 58.2 * (lo - 59.6), 240 + 77.5 * (42.46 - la)];

/** Map position of a city or district; unknown places get a stable spot near the region pin. */
export function placeXY(name: string, region: string): Point {
  const g = GEO[name];
  if (g) return prj(g);
  const p = MAP.pins[region] || [500, 320];
  const a = (hsh(name) % 360) / 57.3;
  const r = 6 + (hsh(name + "r") % 10);
  return [p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r];
}

const RBOX: Record<string, Box> = {};
/** Bounding box of a region outline (Tashkent city belongs to the Tashkent region). */
export function rbox(k: string): Box {
  if (RBOX[k]) return RBOX[k];
  const b: Box = [1e9, 1e9, -1e9, -1e9];
  for (const [p, d] of Object.entries(MAP.paths)) {
    if ((p === "tashkent-city" ? "tashkent" : p) !== k) continue;
    const n = (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    for (let i = 0; i + 1 < n.length; i += 2) {
      b[0] = Math.min(b[0], n[i]);
      b[1] = Math.min(b[1], n[i + 1]);
      b[2] = Math.max(b[2], n[i]);
      b[3] = Math.max(b[3], n[i + 1]);
    }
  }
  if (b[0] > b[2]) {
    // No outline for this key: frame its pin, or the whole country.
    const pin = MAP.pins[k];
    return (RBOX[k] = pin ? [pin[0] - 40, pin[1] - 30, pin[0] + 40, pin[1] + 30] : FULLB);
  }
  return (RBOX[k] = b);
}

/** The region of an outline ("tashkent-city" is drawn apart and belongs to the Tashkent region). */
const regionOfPath = (k: string) => (k === "tashkent-city" ? "tashkent" : k);

/** Region outlines with their fill strength: the more factories a region has, the brighter it is. */
export function regionPaths(countByRegion: Record<string, number>) {
  const most = Math.max(1, ...Object.values(countByRegion));
  return Object.entries(MAP.paths).map(([k, d]) => {
    const r = regionOfPath(k);
    return { k, r, d, a: (0.18 + ((countByRegion[r] ?? 0) / most) * 0.5).toFixed(2) };
  });
}

/** A factory on the map: where it is drawn, and the summary the server gave for it. */
export interface MapFactory {
  /** The factory's code (T-2041). */
  id: string;
  /** The name to show: the company's, or "Factory T-2041" while it is hidden from this buyer. */
  name: string;
  reg: RegionKey;
  /** City or district, as the factory wrote it. */
  dist: string;
  dir: Direction | "";
  tier: Tier;
  x: number;
  y: number;
  summary: FactorySummary;
}

/**
 * Places factories on the map: at their city or district, each moved a little
 * (always the same way) so that neighbours do not cover one another. A factory
 * without a region the map knows is left out.
 */
export function toMapFactories(list: FactorySummary[]): MapFactory[] {
  return list.flatMap((f): MapFactory[] => {
    if (!f.region || !MAP.pins[f.region]) return [];
    const [px, py] = placeXY(f.city || f.region, f.region);
    const angle = (hsh(f.code) % 360) / 57.3;
    const radius = 1.5 + (hsh(f.code + "r") % 40) / 10;
    return [{ id: f.code, name: factoryName(f), reg: f.region, dist: f.city, dir: f.direction, tier: TIER_OF_STATUS[f.makerStatus], x: px + Math.cos(angle) * radius, y: py + Math.sin(angle) * radius, summary: f }];
  });
}

/** Google Maps directions to the factory's city. */
export const routeUrl = (f: MapFactory) => "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent([f.dist, "Uzbekistan"].filter(Boolean).join(", "));
