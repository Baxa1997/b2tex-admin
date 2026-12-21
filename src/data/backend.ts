/**
 * Shapes of the data the portal's API returns (/api/...), shared by the server
 * code that builds them and the screens that show them. They come from the ucode
 * tables listed in ucode/schema.mjs, with ids and names only: never a password
 * hash or a token.
 */
import type { Direction, MakerStatus, RegionKey } from "./types";
import type { Audit } from "./audit";
import type { CompanyFile, Sections } from "./passport";

/** A company. For a manufacturer these are the published passport values. */
export interface Company {
  id: string;
  /** Public number, e.g. T-2041. */
  code: string;
  name: string;
  kind: "maker" | "buyer" | "platform";
  country: string;
  city: string;
  region: RegionKey | "";
  direction: Direction | "";
  makerStatus: MakerStatus;
  blocked: boolean;
  /** A sample company from the prototype (see ucode/seed.mjs). */
  demo: boolean;
  foundedYear: number | null;
  employees: number | null;
  capacity: string;
  moq: string;
  leadTime: string;
  about: string;
  website: string;
  phone: string;
  inn: string;
  director: string;
  /* production capacity */
  productionLines: number | null;
  area: number | null;
  sewers: number | null;
  machines: number | null;
  equipmentType: string;
  lineOutput: number | null;
  capacityReserve: string;
  /* virtual tour and legal passport */
  tourUrl: string;
  tourText: string;
  ogrn: string;
  turnover: string;
  contractsPerYear: number | null;
  languages: string;
  /* location */
  address: string;
  routeUrl: string;
  gmapsUrl: string;
  ymapsUrl: string;
  workHours: string;
  createdAt: string;
}

/** Admin's status of a manufacturer, as the prototype names them (Kanban columns). */
export const ADMIN_STATUSES = ["Basic registration", "Checkup requested", "Verified", "Audited", "Blocked"] as const;
export type AdminStatus = (typeof ADMIN_STATUSES)[number];

export interface Manufacturer extends Company {
  adminStatus: AdminStatus;
}

/** Passport fields a manufacturer can edit; every edit is moderated. */
export type CompanyField =
  | "name"
  | "inn"
  | "region"
  | "city"
  | "direction"
  | "director"
  | "website"
  | "phone"
  | "capacity"
  | "employees"
  | "foundedYear"
  | "moq"
  | "leadTime"
  | "about"
  | "productionLines"
  | "area"
  | "sewers"
  | "machines"
  | "equipmentType"
  | "lineOutput"
  | "capacityReserve"
  | "tourUrl"
  | "tourText"
  | "ogrn"
  | "turnover"
  | "contractsPerYear"
  | "languages"
  | "address"
  | "routeUrl"
  | "gmapsUrl"
  | "ymapsUrl"
  | "workHours";

export interface CompanyFieldDef {
  key: CompanyField;
  label: string;
  /** url: a web address, stored with https:// in front */
  kind: "text" | "long" | "number" | "region" | "direction" | "url";
  max?: number;
  required?: boolean;
}

export const COMPANY_FIELDS: CompanyFieldDef[] = [
  { key: "name", label: "Company name", kind: "text", max: 160, required: true },
  { key: "inn", label: "INN", kind: "text", max: 20 },
  { key: "region", label: "Region", kind: "region" },
  { key: "city", label: "City or district", kind: "text", max: 80 },
  { key: "direction", label: "Specialisation", kind: "direction" },
  { key: "director", label: "Director, name and phone", kind: "text", max: 160 },
  { key: "website", label: "Website", kind: "text", max: 120 },
  { key: "phone", label: "Phone", kind: "text", max: 40 },
  { key: "capacity", label: "Monthly capacity", kind: "text", max: 80 },
  { key: "employees", label: "Employees", kind: "number", max: 1_000_000 },
  { key: "foundedYear", label: "Founded (year)", kind: "number", max: 2100 },
  { key: "moq", label: "Minimum order", kind: "text", max: 80 },
  { key: "leadTime", label: "Lead time", kind: "text", max: 80 },
  { key: "about", label: "About the company", kind: "long", max: 2000 },
  { key: "productionLines", label: "Production lines", kind: "number", max: 10_000 },
  { key: "area", label: "Complex area, m²", kind: "number", max: 100_000_000 },
  { key: "sewers", label: "Sewers", kind: "number", max: 1_000_000 },
  { key: "machines", label: "Machines", kind: "number", max: 1_000_000 },
  { key: "equipmentType", label: "Equipment type", kind: "text", max: 160 },
  { key: "lineOutput", label: "Line output, pcs / month", kind: "number", max: 1_000_000_000 },
  { key: "capacityReserve", label: "Capacity reserve", kind: "text", max: 40 },
  { key: "tourUrl", label: "360° video link (YouTube, Vimeo or direct .mp4)", kind: "url" },
  { key: "tourText", label: "Tour description", kind: "long", max: 600 },
  { key: "ogrn", label: "OGRN", kind: "text", max: 30 },
  { key: "turnover", label: "Turnover per year", kind: "text", max: 60 },
  { key: "contractsPerYear", label: "Contracts per year", kind: "number", max: 1_000_000 },
  { key: "languages", label: "Languages", kind: "text", max: 120 },
  { key: "address", label: "Site address", kind: "text", max: 200 },
  { key: "routeUrl", label: "“Build route” link", kind: "url" },
  { key: "gmapsUrl", label: "Google Maps link", kind: "url" },
  { key: "ymapsUrl", label: "Yandex Maps link", kind: "url" },
  { key: "workHours", label: "Working hours", kind: "text", max: 80 },
];

export const fieldDef = (key: CompanyField) => COMPANY_FIELDS.find((f) => f.key === key)!;

/**
 * Which fields each "Edit" form of the passport holds. A field may be in more
 * than one form (capacity is both a company detail and a capacity figure).
 */
export const FIELD_SETS = {
  details: ["name", "inn", "region", "city", "direction", "director", "website", "phone", "capacity", "employees", "foundedYear", "moq", "leadTime", "about"],
  about: ["about"],
  capacity: ["capacity", "productionLines", "employees", "area", "sewers", "machines", "equipmentType", "lineOutput", "capacityReserve", "leadTime", "moq"],
  tour: ["tourUrl", "tourText"],
  legal: ["ogrn", "inn", "area", "productionLines", "turnover", "contractsPerYear", "director", "languages"],
  location: ["address", "routeUrl", "gmapsUrl", "ymapsUrl", "workHours"],
} as const satisfies Record<string, readonly CompanyField[]>;
export type FieldSet = keyof typeof FIELD_SETS;

export type CompanyValues = Partial<Record<CompanyField, string | number | null>>;

/** A manufacturer's passport edits waiting for a moderator. */
export interface PassportChange {
  id: string;
  /** draft: not sent yet; sent: on moderation; returned: the moderator asked for fixes */
  status: "draft" | "sent" | "returned";
  /** Proposed values of the changed fields only. */
  changes: CompanyValues;
  /** Proposed lists, whole: only the lists that differ from the published ones. */
  sections: Partial<Sections>;
  sentAt: string;
  /** The moderator's comment when returned. */
  comment: string;
  submittedBy: string;
}

/** Number of things changed in a batch: fields plus lists. */
export const changeCount = (c: PassportChange | null | undefined) => (c ? Object.keys(c.changes).length + Object.keys(c.sections).length : 0);

export interface VerificationCall {
  id: string;
  at: string;
  moderator: string;
  result: string;
  note: string;
}

export interface VerificationRequest {
  id: string;
  /** VR-0001 */
  code: string;
  ask: "verification" | "audit";
  address: string;
  sewingLines: number | null;
  note: string;
  /** new: waiting; called: phone check done; approved / rejected: closed */
  status: "new" | "called" | "approved" | "rejected";
  decision: "" | "verified" | "audited" | "rejected";
  decisionComment: string;
  decidedAt: string;
  decidedBy: string;
  submittedBy: string;
  createdAt: string;
  company: Company;
  /** Where the check stands (see STAGES). */
  stage: Stage;
  /** Only on a single request. */
  calls?: VerificationCall[];
  /** Only on a single request: every move to a new stage, oldest first. */
  events?: VerificationEvent[];
}

/** Steps of a verification or audit request, in order. */
export const STAGES = ["sent", "documents", "visit", "scoring", "decision"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<Stage, string> = { sent: "Request sent", documents: "Document check", visit: "Site visit", scoring: "Scoring", decision: "Decision" };

export interface VerificationEvent {
  id: string;
  stage: Stage;
  /** Written by the moderator for the factory to read. */
  note: string;
  actor: string;
  at: string;
}

/** Results a moderator can log for a phone check. "Reached ..." marks the check as done. */
export const CALL_RESULTS = ["Reached · capacity confirmed", "Reached · data does not match", "No answer"] as const;

/** What a manufacturer sees on "Company & verification". */
export interface Passport {
  company: Company;
  /** The published lists (equipment, team, ...). */
  sections: Sections;
  /** IECA grades set by the moderator, by module letter. */
  iecaGrades: Record<string, string>;
  change: PassportChange | null;
  /** When passport edits were last approved ("" if never). */
  lastApprovedAt: string;
  /** The open verification request, or the last decided one. */
  request: VerificationRequest | null;
  /** What the company may apply for now. Empty while a request is open or when audited. */
  canApplyFor: ("verification" | "audit")[];
  files: CompanyFile[];
  audit: Audit;
}

/** The admin's view of one manufacturer. */
export interface ManufacturerDetails {
  company: Manufacturer;
  sections: Sections;
  iecaGrades: Record<string, string>;
  /** Passport edits sent for moderation, if any. */
  change: PassportChange | null;
  requests: VerificationRequest[];
  users: { id: string; name: string; email: string; position: string; activated: boolean; manager: boolean }[];
  files: CompanyFile[];
  audit: Audit;
}

/** The admin's view of one verification request, with what is needed to check the company. */
export interface RequestDetails {
  request: VerificationRequest;
  files: CompanyFile[];
  audit: Audit;
}

/** What a manufacturer sees on "Audit". */
export interface MakerAudit {
  company: Company;
  audit: Audit;
  /** The open request, or the last decided one, with its history. */
  request: VerificationRequest | null;
  canApplyFor: ("verification" | "audit")[];
  /** Evidence files, by id. */
  files: CompanyFile[];
}

/** An application from the landing page's sign-up form. */
export interface Application {
  id: string;
  role: "maker" | "buyer";
  name: string;
  email: string;
  company: string;
  category: string;
  exportsNow: string;
  country: string;
  volume: string;
  phone: string;
  lang: string;
  status: "new" | "contacted" | "approved" | "rejected";
  comment: string;
  decidedAt: string;
  decidedBy: string;
  createdAt: string;
  /** Set once approved. */
  organisation: { id: string; name: string; code: string } | null;
  /**
   * new: an account was created and the person sets a password through an
   * invite link; existing: the email already had a ucode account, so the person
   * signs in with that password.
   */
  account: "" | "new" | "existing";
  /** For a new account: whether the person has set their password. */
  activated: boolean;
}
