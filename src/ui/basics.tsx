/**
 * Small presentational building blocks. Each one reproduces the prototype's
 * markup and class names so styles/portal.css applies unchanged.
 */
import type { CSSProperties, ReactNode } from "react";
import { ICON_PATHS, DIRECTION_ICON_PATHS, type IconName, type DirectionKey } from "./icons";
import type { Tier, Tone } from "@/data/types";
import { TIER } from "@/data/reference";
import { cx } from "@/lib/format";

/** 24x24 stroke icon. className defaults to "i" (the prototype's icon class). */
export function Icon({ name, className = "i", style }: { name: IconName | string; className?: string; style?: CSSProperties }) {
  const d = (ICON_PATHS as Record<string, string>)[name] || "";
  return <svg className={className || undefined} style={style} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />;
}

/** Production direction (segment) icon. */
export function DirIcon({ dir }: { dir: DirectionKey | string }) {
  const d = (DIRECTION_ICON_PATHS as Record<string, string>)[dir] || "";
  return <svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />;
}

/** Status pill: tone ok (green) / wa (amber) / no (red) / nt (grey) / "" (mint). */
export function Pill({ tone = "", children, className }: { tone?: Tone | string; children: ReactNode; className?: string }) {
  return <span className={cx("pill", tone, className)}>{children}</span>;
}

/** Passport colour badge: Grey / Turquoise / Emerald. */
export function TierBadge({ tier }: { tier: Tier }) {
  return (
    <span className={`tier t-${tier}`}>
      <i></i>
      {TIER[tier][0]}
    </span>
  );
}

/** Coloured dot used in legends. */
export const TierDot = ({ color }: { color: string }) => (
  <i style={{ display: "inline-block", width: 10, height: 10, borderRadius: "50%", background: color, marginRight: 6 }} />
);

/** KPI tile. tone "dn" shows the delta in red, "up" in green. */
export function Kpi({ label, value, delta, tone = "" }: { label: ReactNode; value: ReactNode; delta?: ReactNode; tone?: string }) {
  return (
    <div className="card kpi">
      <div className="eb">{label}</div>
      <div className="v">{value}</div>
      <div className={cx("d", tone)}>{delta}</div>
    </div>
  );
}

/** Horizontal step indicator; steps before `current` are done. */
export function Steps({ items, current }: { items: string[]; current: number }) {
  return (
    <div className="steps">
      {items.map((s, i) => (
        <div key={i} className={cx("st", i < current ? "done" : i === current && "cur")}>
          <i className="b"></i>
          <span>{s}</span>
        </div>
      ))}
    </div>
  );
}

export type KvRow = [ReactNode, ReactNode];

/** Key/value grid. cols=3 adds the kv3 layout. */
export function Kv({ rows, cols, className, style }: { rows: KvRow[]; cols?: 3; className?: string; style?: CSSProperties }) {
  return (
    <div className={cx("kv", cols === 3 && "kv3", className)} style={style}>
      {rows.map((r, i) => (
        <div key={i}>
          <span>{r[0]}</span>
          <b>{r[1]}</b>
        </div>
      ))}
    </div>
  );
}

/** Card with a title and a 3-column key/value grid. */
export function KvCard({ title, rows }: { title: ReactNode; rows: KvRow[] }) {
  return (
    <div className="card">
      <h3 style={{ marginBottom: 14 }}>{title}</h3>
      <Kv rows={rows} cols={3} />
    </div>
  );
}

/** Card with a header row (title + optional actions). */
export function Card({ title, actions, children, className, style }: { title?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div className={cx("card", className)} style={style}>
      {(title || actions) && (
        <div className="ch">
          {typeof title === "string" ? <h3>{title}</h3> : title}
          {actions}
        </div>
      )}
      {children}
    </div>
  );
}

/** Highlighted hint box. */
export const Note = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => (
  <div className="note" style={style}>
    {children}
  </div>
);

/** Empty-state block. */
export const Empty = ({ children = "No records yet", card }: { children?: ReactNode; card?: boolean }) => (
  <div className={cx(card && "card", "empty")}>{children}</div>
);

/** Grey photo placeholders in a 3-column grid. */
export function PhotosCard({ n, title = "Photos" }: { n: number; title?: string }) {
  return (
    <div className="card">
      <h3 style={{ marginBottom: 12 }}>{title}</h3>
      <div className="g g3">
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className="photo">
            <Icon name="image" className="" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Document list card: rows [name, meta, status?, tone?]. */
export function DocsCard({ title, rows }: { title: ReactNode; rows: [ReactNode, ReactNode, string?, (Tone | string)?][] }) {
  return (
    <div className="card">
      <h3 style={{ marginBottom: 8 }}>{title}</h3>
      <div className="list">
        {rows.map((r, i) => (
          <div key={i} className="li">
            <div className="ico">
              <Icon name="doc" />
            </div>
            <div className="tx">
              <b>{r[0]}</b>
              <span>{r[1]}</span>
            </div>
            {r[2] ? <Pill tone={r[3] || ""}>{r[2]}</Pill> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

export interface SimpleColumn<T> {
  label: ReactNode;
  render: (row: T, index: number) => ReactNode;
  className?: string;
}

/** Plain table (the prototype's `tbl`). Labels are copied to data-l for the mobile stacked layout. */
export function SimpleTable<T>({ cols, rows, empty, onRowClick }: { cols: SimpleColumn<T>[]; rows: T[]; empty?: ReactNode; onRowClick?: (row: T, i: number) => void }) {
  if (!rows.length) return <div className="empty">{empty || "No records yet"}</div>;
  return (
    <div className="scroll">
      <table className="stack">
        <thead>
          <tr>
            {cols.map((c, i) => (
              <th key={i} className={c.className}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={onRowClick ? "cl" : undefined} onClick={onRowClick ? () => onRowClick(r, i) : undefined} tabIndex={onRowClick ? 0 : undefined}>
              {cols.map((c, j) => (
                <td key={j} className={c.className} data-l={typeof c.label === "string" ? c.label : undefined}>
                  {c.render(r, i)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Card with a title row, optional action button and content (the prototype's `tcard`).
 * Leave `title` out when the card is the whole content of a tab with that name.
 */
export function TableCard({ title, action, children }: { title?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="card">
      {title || action ? (
        <div className="ch" style={title ? undefined : { justifyContent: "flex-end" }}>
          {title ? <h3>{title}</h3> : null}
          {action}
        </div>
      ) : null}
      {children}
    </div>
  );
}

/** Status dropdown used in record headers. Options always carry explicit values. */
export function StatusSelect({ value, options, onChange, label = "Status" }: { value: string; options: string[]; onChange: (v: string) => void; label?: string }) {
  return (
    <select className="in ssel" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

/** Form field wrapper: label + control. */
export function Field({ label, htmlFor, required, children, hint, style }: { label: ReactNode; htmlFor?: string; required?: boolean; children: ReactNode; hint?: ReactNode; style?: CSSProperties }) {
  return (
    <div className="fld" style={style}>
      <label htmlFor={htmlFor}>
        {label}
        {required ? (
          <>
            {" "}
            <em>*</em>
          </>
        ) : null}
      </label>
      {children}
      {hint ? <div className="sm mut">{hint}</div> : null}
    </div>
  );
}

/** Select with explicit option values (needed because the translator rewrites option text). */
export function Select({ value, options, onChange, id, placeholder, className = "in", style, ariaLabel }: {
  value: string;
  options: (string | [string, string])[];
  onChange: (v: string) => void;
  id?: string;
  placeholder?: string;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}) {
  return (
    <select id={id} className={className} style={style} value={value} aria-label={ariaLabel} onChange={(e) => onChange(e.target.value)}>
      {placeholder != null && <option value="">{placeholder}</option>}
      {options.map((o) => {
        const [v, l] = Array.isArray(o) ? o : [o, o];
        return (
          <option key={v} value={v}>
            {l}
          </option>
        );
      })}
    </select>
  );
}
