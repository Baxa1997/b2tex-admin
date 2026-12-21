/** List helpers: defaults, plain text extraction, search / filter / sort. */
import { isValidElement, type ReactNode } from "react";
import type { Column, ListConfig } from "./types";
import { Pill } from "../basics";
import { dt, pd, strip } from "@/lib/format";

type AnyRec = Record<string, unknown>;

/** Plain text of a React node (strings inside elements, recursively). */
export function nodeText(n: ReactNode): string {
  if (n == null || typeof n === "boolean") return "";
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return n.map(nodeText).join(" ");
  if (isValidElement(n)) {
    const p = n.props as { children?: ReactNode; dangerouslySetInnerHTML?: { __html: string } };
    if (p.dangerouslySetInnerHTML) return strip(p.dangerouslySetInnerHTML.__html);
    return nodeText(p.children);
  }
  return "";
}
const clean = (s: string) => s.replace(/\s+/g, " ").trim();

export type Resolved<T> = Required<Pick<ListConfig<T>, "id" | "titleText" | "date" | "start" | "calDate" | "tone" | "status" | "group" | "dateLabel">> &
  ListConfig<T>;

/** Applies the prototype's defaults (x.id, x.d, x.d0, x.st, x.c). */
export function resolve<T>(c: ListConfig<T>): Resolved<T> {
  const r = (x: T) => x as unknown as AnyRec;
  const status = c.status ?? ((x: T) => (r(x).st ? <Pill tone={String(r(x).c ?? "")}>{String(r(x).st)}</Pill> : null));
  return {
    ...c,
    id: c.id ?? ((x) => String(r(x).id)),
    titleText: c.titleText ?? ((x) => clean(nodeText(c.title(x)))),
    date: c.date ?? ((x) => (r(x).d as string) || undefined),
    start: c.start ?? ((x) => (r(x).d0 as string) || undefined),
    calDate: c.calDate ?? c.date ?? ((x) => (r(x).d as string) || undefined),
    tone: c.tone ?? ((x) => String(r(x).c ?? "")),
    status,
    group: c.group ?? ((x) => clean(nodeText(status(x))) || "—"),
    dateLabel: c.dateLabel ?? "Date",
  };
}

export const colText = <T,>(col: Column<T>, x: T) => clean(col.text ? col.text(x) : nodeText(col.render(x)));

export interface FilterDef<T> {
  k: string;
  l: string;
  o: string[] | [string, string][];
  date?: boolean;
  /** The choices are what people typed: shown as written. */
  typed?: boolean;
  get?: (x: T) => string;
}

export const DATE_FILTERS: [string, string][] = [
  ["", "Any date"],
  ["over", "Overdue"],
  ["n7", "Next 7 days"],
  ["n30", "Next 30 days"],
  ["p30", "Last 30 days"],
];
export const SORTS: [string, string][] = [
  ["", "Default order"],
  ["d-desc", "Date · newest first"],
  ["d-asc", "Date · oldest first"],
  ["t-asc", "Name · A to Z"],
  ["t-desc", "Name · Z to A"],
];

/** Filters offered for a list: status (from groups), up to 4 categorical columns, date. */
export function filterDefs<T>(c: Resolved<T>): FilterDef<T>[] {
  const all = c.items;
  const out: FilterDef<T>[] = [];
  const g = c.groups ? [...c.groups] : [];
  all.forEach((x) => {
    const k = c.group(x);
    if (k != null && k !== "" && !g.includes(k)) g.push(k);
  });
  if (g.length > 1) out.push({ k: "g", l: "Status", o: g, get: (x) => c.group(x) });
  c.cols.forEach((col, i) => {
    if (out.length >= 4) return;
    const vals = [...new Set(all.map((x) => colText(col, x)).filter(Boolean))];
    const isNum = vals.every((v) => /^[\d\s.,$%+−-]+$/.test(v) || /^\d{1,2} [A-Z][a-z]{2}/.test(v));
    if (vals.length < 2 || vals.length > 8 || isNum || vals.some((v) => v.length > 34)) return;
    if (out.some((o) => o.o.length === vals.length && (o.o as string[]).every((v) => vals.includes(v)))) return;
    // A status column repeats the status filter above, even when not every status is in use right now.
    const byStatus = out.find((o) => o.k === "g");
    if (byStatus && vals.every((v) => (byStatus.o as string[]).includes(v))) return;
    out.push({ k: "c" + i, l: col.label, o: vals.sort(), typed: col.typed, get: (x) => colText(col, x) });
  });
  if (c.items.some((x) => c.date(x))) out.push({ k: "d", l: c.dateLabel, o: DATE_FILTERS, date: true });
  if (c.filters?.length) {
    const extra: FilterDef<T>[] = c.filters.map((f) => ({ k: "x-" + f.k, l: f.label, o: f.options, typed: f.typed, get: f.get }));
    return [...extra, ...out.filter((d) => !extra.some((x) => x.l === d.l))];
  }
  return out;
}

/** Search + filters + sort, like the prototype's lfilter. */
export function applyList<T>(c: Resolved<T>, q: string, filters: Record<string, string>, sort: string, defs: FilterDef<T>[]) {
  let it = c.items;
  const qq = q.toLowerCase().trim();
  if (qq)
    it = it.filter((x) =>
      (c.titleText(x) + " " + c.id(x) + " " + c.cols.map((k) => colText(k, x)).join(" ")).toLowerCase().includes(qq)
    );
  for (const d of defs) {
    const v = filters[d.k];
    if (!v) continue;
    if (d.date) {
      const now = pd(dt(0)).getTime();
      it = it.filter((x) => {
        const s = c.date(x);
        if (!s) return false;
        const diff = (pd(s).getTime() - now) / 864e5;
        return v === "over" ? diff < 0 : v === "n7" ? diff >= 0 && diff <= 7 : v === "n30" ? diff >= 0 && diff <= 30 : diff < 0 && diff >= -30;
      });
    } else it = it.filter((x) => d.get!(x) === v);
  }
  if (sort) {
    const [k, dir] = sort.split("-");
    const m = dir === "asc" ? 1 : -1;
    it = [...it].sort((a, b) =>
      k === "d" ? (pd(c.date(a) || "1970-01-01").getTime() - pd(c.date(b) || "1970-01-01").getTime()) * m : c.titleText(a).localeCompare(c.titleText(b)) * m
    );
  }
  return it;
}
