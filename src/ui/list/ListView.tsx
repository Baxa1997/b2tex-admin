"use client";
/**
 * List with search, sort, filters and Table / Kanban / Timeline / Calendar modes.
 *
 *   <ListView config={{
 *     key: "buyer-tenders",
 *     items: tenders,
 *     title: (x) => x.t,
 *     cols: [
 *       { label: "Tender", render: (x) => <b>{x.t}</b> },
 *       { label: "Value", render: (x) => usd(x.val), className: "r num" },
 *     ],
 *     group: (x) => x.stage, groups: ["Proposals", "Samples", "Winner"],
 *     dateLabel: "Deadline",
 *   }} />
 *
 * Rows link to /{role}/{view}/{id} unless `href` is given; the view then
 * renders the detail page when the URL has an id.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ListConfig, ListMode } from "./types";
import { applyList, filterDefs, nodeText, resolve, type Resolved } from "./engine";
import { Icon } from "../basics";
import { Dropdown } from "../Dropdown";
import { useListPrefs } from "@/core/store/ui";
import { useRoute, href as mkHref } from "@/core/route";
import { BASE, dt, fd, pd, isoDate, cx } from "@/lib/format";
import { TONE } from "@/data/reference";
import type { Tone } from "@/data/types";

const MODES: [ListMode, string, string][] = [
  ["table", "Table", "table"],
  ["board", "Kanban", "board"],
  ["timeline", "Timeline", "tl"],
  ["calendar", "Calendar", "cal"],
];

const toneColor = (t: string) => TONE[(t as Tone) in TONE ? (t as Tone) : ""];

/** `noHead` leaves out the list's heading: for a list that stands right under a tab with the same name. */
export function ListView<T>({ config, noHead }: { config: ListConfig<T>; noHead?: boolean }) {
  const route = useRoute();
  const router = useRouter();
  const c = useMemo(() => resolve(config), [config]);
  const linkOf = (x: T) => (c.href ? c.href(x) : mkHref(route.role, route.view, c.id(x)));
  const open = (x: T) => router.push(linkOf(x));

  const prefs = useListPrefs();
  const k = c.key;
  const allowed = c.modes ?? MODES.map((m) => m[0]);
  const stored = prefs.mode[k];
  const mode: ListMode = stored && allowed.includes(stored) ? stored : c.defaultMode ?? "table";
  const q = prefs.query[k] ?? "";
  const filters = prefs.filter[k] ?? {};
  const sort = prefs.sort[k] ?? "";
  const rowOpen = prefs.filterOpen[k] !== false;
  const defs = useMemo(() => filterDefs(c), [c]);
  const items = useMemo(() => applyList(c, q, filters, sort, defs), [c, q, filters, sort, defs]);
  const nActive = Object.values(filters).filter(Boolean).length;

  const [sortOpen, setSortOpen] = useState(false);
  const pop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!sortOpen) return;
    const close = (e: MouseEvent) => !pop.current?.contains(e.target as Node) && setSortOpen(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [sortOpen]);

  const n = items.length;
  let body: ReactNode;
  if (!items.length) body = <div className="card empty">{c.empty || "Nothing matches your search"}</div>;
  else if (mode === "board") body = <Board c={c} items={items} open={open} />;
  else if (mode === "timeline") body = <Timeline c={c} items={items} open={open} />;
  else if (mode === "calendar") body = <Calendar c={c} items={items} linkOf={linkOf} />;
  else body = <Table c={c} items={items} open={open} />;

  return (
    <section className="lv">
      {c.head && !noHead ? <h3 className="lvh">{c.head}</h3> : null}
      <div className="lbar">
        <label className="lsrch">
          <Icon name="search" />
          <input placeholder="Search" value={q} aria-label={`Search ${c.head || "list"}`} onChange={(e) => prefs.setQuery(k, e.target.value)} />
        </label>
        <span className="sm mut lcount">{n === 1 ? "1 item" : `${n} items`}</span>
        <div className="ltools">
          <div className={cx("lpop", sortOpen && "open")} ref={pop}>
            <button type="button" className={cx("btn s ltb", sort && "on")} aria-haspopup="true" aria-expanded={sortOpen} title="Sort" onClick={() => setSortOpen(!sortOpen)}>
              <Icon name="sort" />
              <span>Sort</span>
            </button>
            <div className="lmenu" role="menu">
              {[
                ["", "Default order"],
                ["d-desc", "Date · newest first"],
                ["d-asc", "Date · oldest first"],
                ["t-asc", "Name · A to Z"],
                ["t-desc", "Name · Z to A"],
              ].map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  role="menuitemradio"
                  aria-checked={sort === v}
                  className={sort === v ? "on" : undefined}
                  onClick={() => {
                    prefs.setSort(k, v);
                    setSortOpen(false);
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <button type="button" className={cx("btn s ltb", rowOpen && "on")} aria-pressed={rowOpen} title="Filter" onClick={() => prefs.toggleFilterRow(k)}>
            <Icon name="filter" />
            <span>Filter</span>
            {nActive ? <i className="lbd">{nActive}</i> : null}
          </button>
        </div>
        <div className="seg" role="group" aria-label="View">
          {MODES.filter((m) => allowed.includes(m[0])).map(([m, l, ic]) => (
            <button key={m} type="button" className={m === mode ? "on" : undefined} aria-pressed={m === mode} title={l} onClick={() => prefs.setMode(k, m)}>
              <Icon name={ic} />
              <span>{l}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="lfrow" hidden={!rowOpen}>
        {defs.length ? (
          defs.map((d) => (
            <Dropdown
              key={d.k}
              label={d.l}
              active={!!filters[d.k]}
              value={filters[d.k] || ""}
              onChange={(v) => prefs.setFilter(k, d.k, v)}
              options={d.date ? (d.o as [string, string][]).map(([value, label]) => ({ value, label })) : [{ value: "", label: "All" }, ...(d.o as string[]).map((value) => ({ value, label: value, typed: d.typed }))]}
            />
          ))
        ) : (
          <span className="sm mut">No filters for this list</span>
        )}
        {nActive || sort ? (
          <button type="button" className="btn s" onClick={() => prefs.resetFilters(k)}>
            Reset
          </button>
        ) : null}
      </div>
      <div className="lbody">{body}</div>
    </section>
  );
}

function Table<T>({ c, items, open }: { c: Resolved<T>; items: T[]; open: (x: T) => void }) {
  return (
    <div className="card p0">
      <div className="scroll">
        <table className="stack">
          <thead>
            <tr>
              {c.cols.map((k, i) => (
                <th key={i} className={k.className}>
                  {k.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((x) => (
              <tr key={c.id(x)} className="cl" tabIndex={0} onClick={(e) => !isInteractive(e.target) && open(x)} onKeyDown={(e) => e.key === "Enter" && open(x)}>
                {c.cols.map((k, i) => (
                  <td key={i} className={k.className} data-l={k.label}>
                    {k.render(x)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Clicks on links, buttons and inputs inside a row should not open the row. */
const isInteractive = (t: EventTarget) => !!(t as Element).closest?.("a,button,input,select,textarea,label");

/** `column` is the board column the card stands in: a status that only repeats it is left out. */
function BoardCard<T>({ c, x, open, column }: { c: Resolved<T>; x: T; open: (x: T) => void; column: string }) {
  const status = c.status(x);
  return (
    <div className="card bc" tabIndex={0} onClick={(e) => !isInteractive(e.target) && open(x)} onKeyDown={(e) => e.key === "Enter" && open(x)}>
      <span className="sm mut">{c.id(x)}</span>
      <b>{c.title(x)}</b>
      {c.sub ? <span className="sm mut">{c.sub(x)}</span> : null}
      {c.cardKv ? (
        <div className="kv">
          {c.cardKv(x).map((r, i) => (
            <div key={i}>
              <span>{r[0]}</span>
              <b>{r[1]}</b>
            </div>
          ))}
        </div>
      ) : null}
      <div className="bmeta">
        {nodeText(status).trim() === column ? null : status}
        <span className="sm mut num">{`${c.dateLabel}: ${fd(c.date(x))}`}</span>
      </div>
    </div>
  );
}

function Board<T>({ c, items, open }: { c: Resolved<T>; items: T[]; open: (x: T) => void }) {
  const g = c.groups ? [...c.groups] : [];
  items.forEach((x) => {
    const k = c.group(x);
    if (!g.includes(k)) g.push(k);
  });
  return (
    <div className="board">
      {g.map((k) => {
        const xs = items.filter((x) => c.group(x) === k);
        return (
          <div key={k} className="bcol">
            <h4>
              <span>{k}</span>
              <span className="mut num">{xs.length}</span>
            </h4>
            {xs.length ? (
              xs.map((x) =>
                c.card ? (
                  <div key={c.id(x)} onClick={(e) => !isInteractive(e.target) && open(x)}>
                    {c.card(x)}
                  </div>
                ) : (
                  <BoardCard key={c.id(x)} c={c} x={x} open={open} column={k} />
                )
              )
            ) : (
              <div className="sm mut" style={{ padding: 8 }}>
                Empty
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Timeline<T>({ c, items, open }: { c: Resolved<T>; items: T[]; open: (x: T) => void }) {
  const dated = items.filter((x) => c.date(x) || c.start(x));
  const s = dated.map((x) => pd((c.start(x) || c.date(x))!).getTime());
  const e = dated.map((x) => pd((c.date(x) || c.start(x))!).getTime());
  const a = new Date(Math.min(...s, BASE.getTime()));
  const b = new Date(Math.max(...e, BASE.getTime()));
  a.setDate(a.getDate() - 4);
  b.setDate(b.getDate() + 4);
  const span = b.getTime() - a.getTime();
  const P = (d: Date) => ((d.getTime() - a.getTime()) / span) * 100;
  const ticks: Date[] = [];
  const t = new Date(a.getFullYear(), a.getMonth() + 1, 1);
  while (t < b) {
    ticks.push(new Date(t));
    t.setMonth(t.getMonth() + 1);
  }
  const now = <i className="tlnow" style={{ left: P(BASE).toFixed(2) + "%" }} />;
  const sorted = [...dated].sort((x, y) => pd((c.start(x) || c.date(x))!).getTime() - pd((c.start(y) || c.date(y))!).getTime());
  return (
    <div className="card p0 tl">
      <div className="tlr tlh">
        <div className="tll sm mut">{`${c.dateLabel} timeline`}</div>
        <div className="tlt tlax">
          {ticks.map((d) => (
            <span key={d.getTime()} style={{ left: P(d).toFixed(2) + "%" }}>
              {d.toLocaleDateString("en-GB", { month: "short", year: ticks.length > 8 ? "2-digit" : "numeric" })}
            </span>
          ))}
          {now}
        </div>
      </div>
      {sorted.map((x) => {
        const d0 = c.start(x);
        const d1 = c.date(x) || d0!;
        const col = toneColor(c.tone(x));
        return (
          <div key={c.id(x)} className="tlr" tabIndex={0} onClick={() => open(x)} onKeyDown={(ev) => ev.key === "Enter" && open(x)}>
            <div className="tll">
              <b data-noi18n={c.titleTyped ? "" : undefined}>{c.titleText(x)}</b>
              <span className="mut">{d0 ? `${fd(d0)} – ${fd(d1)}` : fd(d1)}</span>
            </div>
            <div className="tlt">
              {now}
              {d0 ? (
                <i className="tlb" style={{ left: P(pd(d0)).toFixed(2) + "%", width: Math.max(0.8, P(pd(d1)) - P(pd(d0))).toFixed(2) + "%", background: col }} />
              ) : (
                <i className="tlm" style={{ left: P(pd(d1)).toFixed(2) + "%", background: col }} />
              )}
            </div>
          </div>
        );
      })}
      <div className="legend" style={{ padding: "10px 14px 12px" }}>
        <span>
          <i className="tlk"></i>
          {`Today, ${fd(dt(0))}`}
        </span>
        <span>{`Bars run from start to ${c.dateLabel.toLowerCase()}`}</span>
      </div>
    </div>
  );
}

function Calendar<T>({ c, items, linkOf }: { c: Resolved<T>; items: T[]; linkOf: (x: T) => string }) {
  const prefs = useListPrefs();
  const k = c.key;
  const cd = (x: T) => c.calDate(x) || c.date(x);
  let off = prefs.cal[k];
  if (off == null) {
    const near =
      items
        .map((x) => cd(x))
        .filter(Boolean)
        .map((s) => pd(s!))
        .sort((p, q) => Math.abs(p.getTime() - BASE.getTime()) - Math.abs(q.getTime() - BASE.getTime()))[0] || BASE;
    off = (near.getFullYear() - BASE.getFullYear()) * 12 + near.getMonth() - BASE.getMonth();
  }
  const m0 = new Date(BASE.getFullYear(), BASE.getMonth() + off, 1);
  const start = new Date(m0);
  start.setDate(1 - ((m0.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
  const by: Record<string, T[]> = {};
  items.forEach((x) => {
    const d = cd(x);
    if (d) (by[d] = by[d] || []).push(x);
  });
  const inMonth = items.filter((x) => {
    const s = cd(x);
    if (!s) return false;
    const d = pd(s);
    return d.getMonth() === m0.getMonth() && d.getFullYear() === m0.getFullYear();
  }).length;
  const today = dt(0);
  return (
    <div className="card">
      <div className="calh">
        <button className="btn s" type="button" aria-label="Previous month" onClick={() => prefs.setCal(k, off! - 1)}>
          ←
        </button>
        <h3>{m0.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</h3>
        <button className="btn s" type="button" aria-label="Next month" onClick={() => prefs.setCal(k, off! + 1)}>
          →
        </button>
        <button className="btn s" type="button" onClick={() => prefs.setCal(k, 0)}>
          Today
        </button>
        <span className="sm mut" style={{ marginLeft: "auto" }}>{`${inMonth} this month · by ${c.dateLabel.toLowerCase()}`}</span>
      </div>
      <div className="cal">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="dw">
            {d}
          </div>
        ))}
        {days.map((d) => {
          const key = isoDate(d);
          const xs = by[key] || [];
          return (
            <div key={key} className={cx("dc", d.getMonth() !== m0.getMonth() && "o", key === today && "t")}>
              <span className="dn">{d.getDate()}</span>
              {xs.slice(0, 3).map((x) => (
                <Link key={c.id(x)} className="cev" style={{ ["--tc" as string]: toneColor(c.tone(x)) }} href={linkOf(x)} title={c.titleText(x)} data-noi18n={c.titleTyped ? "" : undefined}>
                  {c.titleText(x)}
                </Link>
              ))}
              {xs.length > 3 ? <span className="sm mut">{`+${xs.length - 3} more`}</span> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
