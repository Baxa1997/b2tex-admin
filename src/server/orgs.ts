/**
 * Companies (the ucode table `organisation`): reading them, and the
 * moderator's status changes.
 */
import "server-only";
import { randomInt } from "node:crypto";
import type { AdminStatus, Company, CompanyField, Manufacturer } from "@/data/backend";
import type { Direction, MakerStatus, RegionKey } from "@/data/types";
import { DIRN, REG } from "@/data/reference";
import { fail } from "./api";
import { ucode } from "./ucode";

export type OrgRow = {
  guid: string;
  name?: string | null;
  kind?: string | null;
  country?: string | null;
  city?: string | null;
  maker_status?: string | null;
  status?: string | null;
  code?: string | null;
  region?: string | null;
  direction?: string | null;
  founded_year?: number | null;
  employees?: number | null;
  capacity?: string | null;
  moq?: string | null;
  lead_time?: string | null;
  about?: string | null;
  website?: string | null;
  phone?: string | null;
  inn?: string | null;
  director?: string | null;
  demo?: boolean | null;
  production_lines?: number | null;
  area_m2?: number | null;
  sewers?: number | null;
  machines?: number | null;
  equipment_type?: string | null;
  line_output?: number | null;
  capacity_reserve?: string | null;
  tour_url?: string | null;
  tour_text?: string | null;
  ogrn?: string | null;
  turnover?: string | null;
  contracts_per_year?: number | null;
  languages?: string | null;
  address?: string | null;
  route_url?: string | null;
  gmaps_url?: string | null;
  ymaps_url?: string | null;
  work_hours?: string | null;
  /** The trust rating as last counted, and the version of the standard it was counted with (see audit.ts). */
  trust_rating?: number | null;
  rating_key?: string | null;
  /** A buyer company's own profile (see company.ts): its kind, what it buys (keys, comma-separated) and its messengers. */
  buyer_type?: string | null;
  buying?: string | null;
  telegram?: string | null;
  whatsapp?: string | null;
  /** When staff blocked the company, who and why (see buyers.ts). Meaningful only while `status` is "blocked". */
  blocked_at?: string | null;
  blocked_by_name?: string | null;
  block_reason?: string | null;
  created_at?: string | null;
};

/** Passport field -> column of `organisation`. */
export const COLUMN: Record<CompanyField, keyof OrgRow> = {
  name: "name",
  inn: "inn",
  region: "region",
  city: "city",
  direction: "direction",
  director: "director",
  website: "website",
  phone: "phone",
  capacity: "capacity",
  employees: "employees",
  foundedYear: "founded_year",
  moq: "moq",
  leadTime: "lead_time",
  about: "about",
  productionLines: "production_lines",
  area: "area_m2",
  sewers: "sewers",
  machines: "machines",
  equipmentType: "equipment_type",
  lineOutput: "line_output",
  capacityReserve: "capacity_reserve",
  tourUrl: "tour_url",
  tourText: "tour_text",
  ogrn: "ogrn",
  turnover: "turnover",
  contractsPerYear: "contracts_per_year",
  languages: "languages",
  address: "address",
  routeUrl: "route_url",
  gmapsUrl: "gmaps_url",
  ymapsUrl: "ymaps_url",
  workHours: "work_hours",
};

const MAKER_STATUSES: MakerStatus[] = ["basic", "verified", "audited"];
const KINDS = ["maker", "buyer", "platform"] as const;

/** ucode's timestamps carry no zone ("2026-12-19T07:48:06.46886"); they are UTC. */
export const iso = (t: string | null | undefined) => (t ? (/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : t + "Z") : "");

const num = (v: unknown) => (typeof v === "number" ? v : null);

export function toCompany(o: OrgRow): Company {
  return {
    id: o.guid,
    code: o.code ?? "",
    name: o.name ?? "",
    kind: KINDS.find((k) => k === o.kind) ?? "maker",
    country: o.country ?? "",
    city: o.city ?? "",
    region: o.region && o.region in REG ? (o.region as RegionKey) : "",
    direction: o.direction && o.direction in DIRN ? (o.direction as Direction) : "",
    makerStatus: MAKER_STATUSES.find((s) => s === o.maker_status) ?? "basic",
    blocked: o.status === "blocked",
    demo: o.demo === true,
    foundedYear: num(o.founded_year),
    employees: num(o.employees),
    capacity: o.capacity ?? "",
    moq: o.moq ?? "",
    leadTime: o.lead_time ?? "",
    about: o.about ?? "",
    website: o.website ?? "",
    phone: o.phone ?? "",
    inn: o.inn ?? "",
    director: o.director ?? "",
    productionLines: num(o.production_lines),
    area: num(o.area_m2),
    sewers: num(o.sewers),
    machines: num(o.machines),
    equipmentType: o.equipment_type ?? "",
    lineOutput: num(o.line_output),
    capacityReserve: o.capacity_reserve ?? "",
    tourUrl: o.tour_url ?? "",
    tourText: o.tour_text ?? "",
    ogrn: o.ogrn ?? "",
    turnover: o.turnover ?? "",
    contractsPerYear: num(o.contracts_per_year),
    languages: o.languages ?? "",
    address: o.address ?? "",
    routeUrl: o.route_url ?? "",
    gmapsUrl: o.gmaps_url ?? "",
    ymapsUrl: o.ymaps_url ?? "",
    workHours: o.work_hours ?? "",
    createdAt: iso(o.created_at),
  };
}

/** The moderator's status of a manufacturer; "Checkup requested" means it has an open verification request. */
export function adminStatus(c: Company, hasOpenRequest: boolean): AdminStatus {
  if (c.blocked) return "Blocked";
  if (c.makerStatus === "audited") return "Audited";
  if (c.makerStatus === "verified") return "Verified";
  return hasOpenRequest ? "Checkup requested" : "Basic registration";
}

export async function getOrg(id: string): Promise<OrgRow | null> {
  return (await ucode.list<OrgRow>("organisation", { guid: [id] }, 1))[0] ?? null;
}

/** A manufacturer by its public code (T-2041) or its id. */
export async function getMakerRow(codeOrId: string): Promise<OrgRow | null> {
  if (!codeOrId) return null;
  const byCode = (await ucode.list<OrgRow>("organisation", { code: [codeOrId], kind: ["maker"] }, 1))[0];
  if (byCode) return byCode;
  // Not a code: try it as an id (ucode rejects a filter on `guid` that is not a UUID).
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(codeOrId)) return null;
  const byId = await getOrg(codeOrId);
  return byId?.kind === "maker" ? byId : null;
}

/** Organisation ids that have an open verification request. */
export async function orgsWithOpenRequest(): Promise<Set<string>> {
  const rows = await ucode.list<{ guid: string; organisation_id?: string | null }>("verification_request", { status: ["new", "called"] }, 500);
  return new Set(rows.map((r) => r.organisation_id ?? "").filter(Boolean));
}

export async function listManufacturers(): Promise<Manufacturer[]> {
  const [rows, open] = await Promise.all([ucode.list<OrgRow>("organisation", { kind: ["maker"] }, 500), orgsWithOpenRequest()]);
  return rows
    .map(toCompany)
    .map((c) => ({ ...c, adminStatus: adminStatus(c, open.has(c.id)) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The moderator sets a manufacturer's status by hand. "Checkup requested" cannot
 * be set: it follows from an open verification request.
 */
export async function setAdminStatus(org: OrgRow, status: AdminStatus) {
  const change: Partial<OrgRow> =
    status === "Blocked"
      ? { status: "blocked" }
      : status === "Audited"
        ? { status: "active", maker_status: "audited" }
        : status === "Verified"
          ? { status: "active", maker_status: "verified" }
          : status === "Basic registration"
            ? { status: "active", maker_status: "basic" }
            : {};
  if (!Object.keys(change).length) throw fail("status_not_settable");
  await ucode.update("organisation", org.guid, change);
}

/** A free public code for a new company: T-#### for manufacturers, B-#### for buyers. */
export async function newCode(kind: "maker" | "buyer"): Promise<string> {
  const prefix = kind === "maker" ? "T-" : "B-";
  for (let i = 0; i < 20; i++) {
    const code = prefix + randomInt(1000, 10000);
    if (!(await ucode.list("organisation", { code: [code] }, 1)).length) return code;
  }
  throw new Error("could not find a free company code");
}
