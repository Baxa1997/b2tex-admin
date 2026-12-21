/**
 * The lists of a manufacturer's passport (equipment, catalog, team, ...)
 * and the files a company uploads. Shared by the server, which checks and
 * stores them, and the screens that show and edit them.
 *
 * A list is stored whole: the published one in the ucode table
 * `passport_section`, a proposed one inside the company's open
 * `passport_change` until a moderator approves it.
 *
 * The certificates are the exception: that list is not edited in the passport.
 * It is the certificates B2Tex has confirmed (see @/data/certificates).
 */
import IECA_SEED from "./seed/IECA.json";

export type SectionKey = "tl" | "equip" | "capab" | "wh" | "catalog" | "certs" | "geo" | "team" | "brands" | "dirs" | "ieca";

/** year: 1900-2100; percent: 0-100; date: YYYY-MM-DD */
export type CellKind = "text" | "number" | "year" | "percent" | "date" | "select";

export interface SectionColumn {
  key: string;
  label: string;
  kind: CellKind;
  options?: string[];
  /** Longest text accepted (default 200). */
  max?: number;
}

export interface SectionDef {
  key: SectionKey;
  /** One row, as in "Add equipment". */
  item: string;
  /** Card title. */
  title: string;
  /** The first column is required. */
  columns: SectionColumn[];
  maxRows: number;
  /** A fixed set of rows that are only edited (IECA modules). */
  fixed?: boolean;
  /** Not edited in the passport: the rows come from elsewhere in the portal (certificates). */
  managed?: boolean;
}

const col = (key: string, label: string, kind: CellKind = "text", options?: string[]): SectionColumn => ({ key, label, kind, options });

export const SECTIONS: Record<SectionKey, SectionDef> = {
  tl: { key: "tl", item: "Timeline event", title: "Timeline", columns: [col("year", "Year", "year"), col("ev", "Event")], maxRows: 60 },
  equip: { key: "equip", item: "Equipment", title: "Equipment", columns: [col("name", "Equipment"), col("model", "Model"), col("units", "Units", "number"), col("year", "Year", "year")], maxRows: 200 },
  capab: { key: "capab", item: "Capability block", title: "Factory profile · capability blocks", columns: [col("name", "Block"), col("desc", "Description")], maxRows: 60 },
  wh: {
    key: "wh",
    item: "Warehouse or store",
    title: "Warehouses and stores",
    columns: [col("name", "Name"), col("type", "Type", "select", ["Warehouse", "Store", "Outlet"]), col("loc", "Location"), col("area", "Area, m²", "number")],
    maxRows: 60,
  },
  catalog: { key: "catalog", item: "Product", title: "Product catalog", columns: [col("name", "Product"), col("cat", "Category"), col("price", "Price from, $", "number"), col("moq", "MOQ, pcs", "number")], maxRows: 300 },
  // The certificates B2Tex has confirmed (My certificates); the row id is the certificate's code.
  certs: {
    key: "certs",
    item: "Certificate",
    title: "Certificates and standards",
    columns: [col("name", "Certificate"), col("no", "Certificate no."), col("org", "Issued by"), col("until", "Valid until", "date")],
    maxRows: 200,
    managed: true,
  },
  geo: { key: "geo", item: "Country", title: "Export countries", columns: [col("name", "Country"), col("share", "Share of export, %", "percent"), col("since", "Since", "year")], maxRows: 100 },
  team: {
    key: "team",
    item: "Contact",
    title: "Team and contacts",
    columns: [col("role", "Role"), col("dept", "Department", "select", ["Management", "Sales", "Production", "Logistics", "Quality"]), col("name", "Name"), col("phone", "Phone")],
    maxRows: 60,
  },
  brands: { key: "brands", item: "Brand", title: "Brands worked with", columns: [col("name", "Brand"), col("country", "Country"), col("since", "Since", "year")], maxRows: 100 },
  dirs: { key: "dirs", item: "Direction", title: "How to get there", columns: [col("name", "Direction"), col("time", "Time")], maxRows: 20 },
  // One row per IECA module (the row id is the module letter); the factory fills in two cells.
  ieca: { key: "ieca", item: "Module", title: "Final IECA assessment", columns: [col("avail", "Availability / quantity"), col("vol", "Function / volume per day")], maxRows: 16, fixed: true },
};

export const SECTION_KEYS = Object.keys(SECTIONS) as SectionKey[];
export const isSectionKey = (k: unknown): k is SectionKey => typeof k === "string" && k in SECTIONS;

/** A row of a list. `id` is given by the server and stays with the row. */
export type SectionRow = { id: string } & Record<string, string | number | null>;
export type Sections = Record<SectionKey, SectionRow[]>;

/** IECA modules: [letter, icon, name]. */
export const IECA_MODULES = IECA_SEED as [string, string, string][];
/** Grades a moderator can give a module. */
export const IECA_GRADES = ["A", "B", "C", "N/A"] as const;

export const emptySections = (): Sections => ({
  tl: [],
  equip: [],
  capab: [],
  wh: [],
  catalog: [],
  certs: [],
  geo: [],
  team: [],
  brands: [],
  dirs: [],
  ieca: IECA_MODULES.map((m) => ({ id: m[0], avail: "", vol: "" })),
});

/** True when two versions of a list hold the same rows in the same order. */
export const sameRows = (a: SectionRow[], b: SectionRow[]) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- files ---------- */

export type FileKind = "document" | "photo" | "evidence";
export type FileStatus = "pending" | "approved" | "rejected";

/** Kinds of document a company uploads for verification. */
export const DOC_TYPES = [
  ["registration", "Company registration certificate"],
  ["authority", "Authority document"],
  ["equipment", "Equipment list"],
  ["certificate", "Certificate"],
  ["other", "Other document"],
] as const;
export type DocType = (typeof DOC_TYPES)[number][0];
export const docTypeName = (t: string) => DOC_TYPES.find((d) => d[0] === t)?.[1] ?? "Other document";

/** An uploaded file, as the screens see it. The file itself is at /api/files/{id}. */
export interface CompanyFile {
  id: string;
  kind: FileKind;
  docType: DocType | "";
  title: string;
  fileName: string;
  mime: string;
  /** Bytes. */
  size: number;
  status: FileStatus;
  /** The moderator's comment when rejected. */
  comment: string;
  /** Evidence: the audit indicator it belongs to. */
  ref: string;
  uploadedBy: string;
  createdAt: string;
}

/** What the upload form and the server both enforce. */
export const FILE_RULES = {
  maxBytes: 10 * 1024 * 1024,
  maxPhotos: 40,
  maxDocuments: 80,
  /** What the file picker offers; the server checks the content itself. */
  photoAccept: "image/jpeg,image/png,image/webp",
  documentAccept: ".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx",
};

export const fileUrl = (f: { id: string }, opts: { thumb?: boolean; download?: boolean } = {}) =>
  `/api/files/${f.id}${opts.thumb ? "?thumb=1" : opts.download ? "?download=1" : ""}`;

/** "1.4 MB" */
export const fileSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
