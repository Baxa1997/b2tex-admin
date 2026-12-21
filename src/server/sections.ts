/**
 * The lists of a manufacturer's passport (equipment, catalog, team, ...).
 * The published version of each list is one row of the ucode table
 * `passport_section`; what the lists are is defined in @/data/passport.
 *
 * The certificate list is not stored here: it is read from the factory's
 * confirmed certificates (certificates.ts).
 */
import "server-only";
import { randomBytes } from "node:crypto";
import { IECA_GRADES, IECA_MODULES, SECTIONS, SECTION_KEYS, emptySections, isSectionKey, type SectionDef, type SectionKey, type SectionRow, type Sections } from "@/data/passport";
import { fail, oneOf } from "./api";
import { passportCertificates } from "./certificates";
import { ucode } from "./ucode";

type SectionRecord = { guid: string; organisation_id?: string | null; section?: string | null; rows?: string | null };

/** The row of `passport_section` that keeps the moderator's IECA grades. */
const GRADES = "ieca_grade";

const newId = () => randomBytes(6).toString("base64url");

function fromJson(raw: string | null | undefined): unknown[] {
  try {
    const v: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/**
 * Checks rows sent by a browser and returns them in their stored form: known
 * columns only, typed, each with an id. Throws `invalid_rows` naming the list,
 * the row and the column.
 */
export function cleanRows(def: SectionDef, input: unknown): SectionRow[] {
  if (!Array.isArray(input)) throw fail("invalid_rows", 400, { section: def.key });
  if (input.length > def.maxRows) throw fail("too_many_rows", 400, { section: def.key, max: def.maxRows });
  const bad = (row: number, column: string) => fail("invalid_rows", 400, { section: def.key, row, column });

  const rows = input.map((raw, i): SectionRow => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw bad(i, "");
    const src = raw as Record<string, unknown>;
    const out: SectionRow = { id: typeof src.id === "string" && /^[\w-]{1,24}$/.test(src.id) ? src.id : newId() };
    def.columns.forEach((c, j) => {
      const v = src[c.key];
      if (c.kind === "text" || c.kind === "select" || c.kind === "date") {
        const s = typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
        if (s.length > (c.max ?? 200)) throw bad(i, c.key);
        if (s && c.kind === "select" && !c.options?.includes(s)) throw bad(i, c.key);
        if (s && c.kind === "date" && (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)))) throw bad(i, c.key);
        out[c.key] = s;
      } else {
        if (v === "" || v == null) out[c.key] = null;
        else {
          const n = typeof v === "number" ? v : Number(String(v).trim().replace(/[\s,]/g, ""));
          const [min, max] = c.kind === "year" ? [1900, 2100] : c.kind === "percent" ? [0, 100] : [0, 1_000_000_000];
          if (!Number.isFinite(n) || n < min || n > max || (c.kind === "year" && !Number.isInteger(n))) throw bad(i, c.key);
          out[c.key] = n;
        }
      }
      // The first column names the row.
      if (j === 0 && !def.fixed && (out[c.key] === "" || out[c.key] === null)) throw bad(i, c.key);
    });
    return out;
  });

  if (def.fixed) {
    // IECA: exactly one row per module, in the standard's order.
    return IECA_MODULES.map((m) => {
      const r = rows.find((x) => x.id === m[0]);
      return { id: m[0], avail: r?.avail ?? "", vol: r?.vol ?? "" };
    });
  }
  const seen = new Set<string>();
  for (const r of rows) {
    if (seen.has(r.id)) r.id = newId();
    seen.add(r.id);
  }
  return rows;
}

/** Rows as stored, read back defensively: whatever is in the table, the screens get valid rows. */
function storedRows(def: SectionDef, raw: string | null | undefined): SectionRow[] {
  try {
    return cleanRows(def, fromJson(raw).slice(0, def.maxRows));
  } catch {
    return def.fixed ? cleanRows(def, []) : [];
  }
}

function toGrades(raw: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of fromJson(raw)) {
    const row = r as { id?: unknown; grade?: unknown };
    const grade = oneOf(row?.grade, IECA_GRADES);
    if (typeof row?.id === "string" && IECA_MODULES.some((m) => m[0] === row.id) && grade) out[row.id] = grade;
  }
  return out;
}

/** Proposed lists kept inside a `passport_change`: known lists only, each one valid. */
export function proposedSections(raw: unknown): Partial<Sections> {
  const out: Partial<Sections> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    // A list that is not edited in the passport cannot be proposed either.
    if (!isSectionKey(k) || SECTIONS[k].managed) continue;
    try {
      out[k] = cleanRows(SECTIONS[k], v);
    } catch {
      // a list that no longer fits the definitions is dropped
    }
  }
  return out;
}

/** A company's published lists and its IECA grades. */
export async function publishedSections(orgId: string): Promise<{ sections: Sections; iecaGrades: Record<string, string> }> {
  const [records, certificates] = await Promise.all([ucode.list<SectionRecord>("passport_section", { organisation_id: [orgId] }, 100), passportCertificates(orgId)]);
  const sections = emptySections();
  for (const k of SECTION_KEYS) {
    if (SECTIONS[k].managed) continue;
    const rec = records.find((r) => r.section === k);
    if (rec) sections[k] = storedRows(SECTIONS[k], rec.rows);
  }
  sections.certs = certificates;
  return { sections, iecaGrades: toGrades(records.find((r) => r.section === GRADES)?.rows) };
}

async function writeRecord(orgId: string, section: string, rows: unknown[], by: string) {
  const current = (await ucode.list<SectionRecord>("passport_section", { organisation_id: [orgId], section: [section] }, 1))[0];
  const data = { rows: JSON.stringify(rows), updated_by_name: by }; // a JSON field holds a string
  if (current) await ucode.update("passport_section", current.guid, data);
  else await ucode.create("passport_section", { organisation_id: orgId, section, ...data });
}

/** Publishes a list: replaces the company's published rows with these. */
export const publishSection = (orgId: string, key: SectionKey, rows: SectionRow[], by: string) => writeRecord(orgId, key, rows, by);

/** A moderator grades one IECA module ("" removes the grade). */
export async function setIecaGrade(orgId: string, by: string, moduleInput: unknown, gradeInput: unknown) {
  const letter = oneOf(moduleInput, IECA_MODULES.map((m) => m[0]));
  if (!letter) throw fail("invalid_module");
  const grade = gradeInput === "" ? "" : oneOf(gradeInput, IECA_GRADES);
  if (grade === null) throw fail("invalid_grade");
  const { iecaGrades } = await publishedSections(orgId);
  if (grade) iecaGrades[letter] = grade;
  else delete iecaGrades[letter];
  await writeRecord(orgId, GRADES, Object.entries(iecaGrades).map(([id, g]) => ({ id, grade: g })), by);
}
