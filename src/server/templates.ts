/**
 * The specification templates tenders are made from (Settings → Tender TZ
 * templates), kept in the ucode table `tender_template`.
 *
 * B2Tex staff create, change, hide and delete them; a buyer picks one that is
 * shown. A published tender keeps its own copy of the specification, so
 * nothing done here reaches a tender that exists.
 *
 * While the table is empty the portal writes the templates it ships with into
 * it, once (STARTING_TEMPLATES). Staff cannot delete the last template, so an
 * empty table always means "not started yet".
 *
 * A template is one row and every change writes the whole row. Each save
 * names the version it changes: if somebody else saved meanwhile it is
 * refused, instead of quietly undoing their work. Writes run one at a time
 * (queue.ts).
 */
import "server-only";
import { STARTING_TEMPLATES, TEMPLATE_LANGS, TEMPLATE_RULES, TENDER_RULES, type AdminTemplate, type TzFieldType, type TzItem, type TzSection, type TzTemplate } from "@/data/tenders";
import type { Me } from "@/data/types";
import { fail, notFound, oneOf, text } from "./api";
import { iso } from "./orgs";
import { inOrder } from "./queue";
import { ucode } from "./ucode";

type Row = {
  guid: string;
  key?: string | null;
  path?: string | null;
  lang?: string | null;
  sizes?: string | null;
  item_type?: string | null;
  sections?: string | null;
  shown?: boolean | null;
  version?: number | null;
  updated_by_name?: string | null;
  changed_at?: string | null;
  created_at?: string | null;
};

const R = TEMPLATE_RULES;
const QUEUE = "tender-templates";
const KEY = /^[a-z0-9_-]{1,40}$/i;
const FIELD_TYPES: TzFieldType[] = ["text", "number", "select", "date"];
const actor = (me: Me) => me.user.name || me.user.email;
const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const parse = (raw: string | null | undefined): unknown => {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null; // an unreadable value is shown as empty
  }
};

/* ---------- what a template may hold ---------- */

/** A string no longer than `max`; throws when what was typed is longer, so nothing is cut off unnoticed. */
function short(v: unknown, max: number, field: string): string {
  const t = typeof v === "string" ? v.trim() : "";
  if (t.length > max) throw fail("invalid_field", 400, { field });
  return t;
}

function cleanItem(raw: unknown, kind: "f" | "c"): TzItem {
  const it = record(raw);
  const l = short(it.l, R.labelMax, "Field label");
  if (!l) throw fail(kind === "f" ? "field_label_required" : "item_label_required");
  if (kind === "c") return { l, on: it.on === true || it.on === 1 };
  const t = it.t == null || it.t === "" ? "text" : oneOf(it.t, FIELD_TYPES);
  if (!t) throw fail("invalid_field", 400, { field: "Type" });
  const item: TzItem = { l, t, req: it.req === 1 || it.req === true ? 1 : 0 };
  if (t === "select") {
    const o = [...new Set(list(it.o).map((x) => short(x, R.optionMax, "Dropdown options")).filter(Boolean))];
    if (!o.length) throw fail("options_required");
    if (o.length > R.maxOptions) throw fail("too_many_rows", 409);
    item.o = o;
  } else {
    // A default is a value like any a buyer types: no longer than one.
    const v = short(it.v, TENDER_RULES.valueMax, "Default value");
    if (v) item.v = v;
  }
  const ph = short(it.ph, R.labelMax, "Placeholder");
  if (ph) item.ph = ph;
  return item;
}

function cleanSections(raw: unknown): TzSection[] {
  const sections = list(raw);
  if (sections.length > R.maxSections) throw fail("too_many_rows", 409);
  const out = sections.map((x): TzSection => {
    const s = record(x);
    const n = short(s.n, R.nameMax, "Section name");
    if (!n) throw fail("section_name_required");
    const k = s.k === "f" ? "f" : "c";
    const items = list(s.items);
    if (items.length > R.maxItems) throw fail("too_many_rows", 409);
    return { n, d: short(s.d, R.hintMax, "Hint under the title"), k, items: items.map((it) => cleanItem(it, k)), ...(s.files === 1 || s.files === true ? { files: 1 } : {}) };
  });
  // The tender's files and extra requirements have one place in the form.
  if (out.filter((s) => s.files).length > 1) throw fail("one_files_section");
  return out;
}

/** The parts of a template staff type: the category and what the form says about it. */
function cleanHead(input: Record<string, unknown>) {
  const path = list(input.path)
    .map((p) => short(p, R.nameMax, "Category path"))
    .filter(Boolean);
  if (path.length < R.minLevels) throw fail("path_required");
  if (path.length > R.maxLevels) throw fail("invalid_field", 400, { field: "Category path" });
  return { path, lang: oneOf(input.lang, TEMPLATE_LANGS) ?? TEMPLATE_LANGS[0], sizes: short(input.sizes, R.nameMax, "Size range"), type: short(input.type, R.nameMax, "Item type") };
}

/* ---------- rows ---------- */

const toTemplate = (r: Row): AdminTemplate => {
  let sec: TzSection[] = [];
  try {
    sec = cleanSections(parse(r.sections));
  } catch {
    // A row that no longer keeps to the rules is shown without sections, to be repaired in the editor.
  }
  return {
    id: r.key ?? "",
    path: list(parse(r.path)).filter((p): p is string => typeof p === "string"),
    lang: r.lang ?? "",
    sizes: r.sizes ?? "",
    type: r.item_type ?? "",
    sec,
    version: typeof r.version === "number" ? r.version : 1,
    shown: r.shown === true,
    changedAt: iso(r.changed_at),
    changedBy: r.updated_by_name ?? "",
  };
};

/** As a row: JSON fields hold strings. */
const toRow = (t: Pick<TzTemplate, "path" | "lang" | "sizes" | "type" | "sec">) => ({ path: JSON.stringify(t.path), lang: t.lang, sizes: t.sizes, item_type: t.type, sections: JSON.stringify(t.sec) });

const byPath = (a: Row, b: Row) => (a.created_at ?? "").localeCompare(b.created_at ?? "");
const stored = async () => (await ucode.listAll<Row>("tender_template")).sort(byPath);

/** Every template, the oldest first. An empty table is started with the templates the portal ships with. */
async function rows(): Promise<Row[]> {
  const have = await stored();
  if (have.length) return have;
  return inOrder(QUEUE, async () => {
    const again = await stored();
    if (again.length) return again;
    for (const t of STARTING_TEMPLATES) await ucode.create("tender_template", { key: t.id, ...toRow(t), shown: true, version: 1, updated_by_name: "", changed_at: new Date().toISOString() });
    return stored();
  });
}

/* ---------- for buyers ---------- */

/** What a buyer's form needs of a template: never who changed it. */
const forBuyers = (t: AdminTemplate): TzTemplate => ({ id: t.id, path: t.path, lang: t.lang, sizes: t.sizes, type: t.type, sec: t.sec, version: t.version });

/** The templates a buyer can make a tender from. */
export async function shownTemplates(): Promise<TzTemplate[]> {
  return (await rows())
    .map(toTemplate)
    .filter((t) => t.shown && t.sec.length)
    .map(forBuyers);
}

/** A template a tender can be made from, by its key; null when it is hidden, deleted or unknown. */
export async function templateForTender(key: unknown): Promise<TzTemplate | null> {
  if (typeof key !== "string" || !KEY.test(key)) return null;
  return (await shownTemplates()).find((t) => t.id === key) ?? null;
}

/* ---------- for B2Tex staff ---------- */

export const adminTemplates = async (): Promise<AdminTemplate[]> => (await rows()).map(toTemplate);

const pathKey = (path: string[]) => path.map((p) => p.toLowerCase().replace(/\s+/g, " ")).join(" / ");

/** Runs one change of the templates in its turn, on the rows as they are then, and answers with all of them afterwards. */
async function change(work: (all: Row[]) => Promise<void>): Promise<AdminTemplate[]> {
  await rows(); // outside the queue: starting an empty table takes its own turn there
  return inOrder(QUEUE, async () => {
    await work(await stored());
    return (await stored()).map(toTemplate);
  });
}

function find(all: Row[], key: string): Row {
  const row = KEY.test(key) ? all.find((r) => r.key === key) : undefined;
  if (!row) throw notFound();
  return row;
}

/**
 * A new template: empty, or with the sections of another one. It starts
 * hidden, so buyers do not meet a half-built form.
 */
export async function createTemplate(me: Me, input: Record<string, unknown>): Promise<{ templates: AdminTemplate[]; key: string }> {
  const head = cleanHead(input);
  const key = "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const templates = await change(async (all) => {
    if (all.length >= R.maxTemplates) throw fail("too_many_rows", 409);
    if (all.some((r) => pathKey(toTemplate(r).path) === pathKey(head.path))) throw fail("path_taken", 409);
    const from = typeof input.copyFrom === "string" && input.copyFrom ? find(all, input.copyFrom) : null;
    await ucode.create("tender_template", { key, ...toRow({ ...head, sec: from ? toTemplate(from).sec : [] }), shown: false, version: 1, updated_by_name: actor(me), changed_at: new Date().toISOString() });
  });
  return { templates, key };
}

/**
 * Saves a template as a whole: its category, its sections and whether buyers
 * see it. `version` is the one the editor loaded; a template somebody else
 * saved since is not overwritten. A template is shown only with a section in it.
 */
export async function saveTemplate(me: Me, key: string, input: Record<string, unknown>): Promise<AdminTemplate[]> {
  const t = record(input.template);
  const head = cleanHead(t);
  const sec = cleanSections(t.sec);
  const shown = t.shown === true;
  if (shown && !sec.some((s) => s.items.length)) throw fail("template_empty");
  return change(async (all) => {
    const row = find(all, key);
    const version = typeof row.version === "number" ? row.version : 1;
    if (input.version !== version) throw fail("template_changed", 409);
    if (all.some((r) => r.guid !== row.guid && pathKey(toTemplate(r).path) === pathKey(head.path))) throw fail("path_taken", 409);
    await ucode.update("tender_template", row.guid, { ...toRow({ ...head, sec }), shown, version: version + 1, updated_by_name: actor(me), changed_at: new Date().toISOString() });
  });
}

/** Deletes a template. Tenders made from it keep their specification. The last template stays. */
export async function removeTemplate(key: string): Promise<AdminTemplate[]> {
  return change(async (all) => {
    const row = find(all, key);
    if (all.length < 2) throw fail("last_template", 409);
    await ucode.remove("tender_template", row.guid);
  });
}
