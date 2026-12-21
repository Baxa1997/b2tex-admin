"use client";
/**
 * Small pieces the production tracking screens share: links, the progress
 * ring, the lot thumbnail, the cover illustration, the confirmation level
 * badge, the 11-stage tracker and the report tables.
 */
import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import GARM_SEED from "@/data/seed/GARM.json";
import { LEVELS, STAGES, STAGE_COUNT, type Lot, type Order } from "@/data/orders";
import type { Role } from "@/data/types";
import { Icon } from "@/ui";
import { cx, fmt, hsh } from "@/lib/format";

/** The tracking view of a panel (maker and buyer: tracking, admin: orders). */
export const trackView = (role: Role) => (role === "admin" ? "orders" : "tracking");

type LinkTo = (view: string, ...rest: (string | number)[]) => string;
export const orderHref = (link: LinkTo, role: Role, o: { code: string }) => link(trackView(role), o.code);
/** Link to a lot, optionally at stage i (0-based): /{role}/tracking/OR-0003/LOT-0007/s4 */
export const lotHref = (link: LinkTo, role: Role, o: { code: string }, l: { code: string }, i?: number) =>
  i != null ? link(trackView(role), o.code, l.code, "s" + (i + 1)) : link(trackView(role), o.code, l.code);

/** "2027-01-15" -> "15/01" */
export const shortDay = (s?: string) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "");
/** "5,000 pcs" */
export const pcs = (n: number) => `${fmt(n)} pcs`;
/** Money with cents only when there are some: "$95,400", "$15,685.50". */
export const money = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
/** A cover colour that stays the same for an order. */
export const hueOf = (o: Pick<Order, "code">) => hsh(o.code) % 360;

/** Circular progress with the percentage in the middle. */
export function Ring({ p, size = 64 }: { p: number; size?: number }) {
  return (
    <svg className="ring" viewBox="0 0 36 36" width={size} height={size} aria-label={`${p}%`}>
      <circle cx="18" cy="18" r="15.5" fill="none" stroke="rgba(134,223,204,.14)" strokeWidth="3.4" />
      <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--mint)" strokeWidth="3.4" strokeLinecap="round" strokeDasharray={`${(p * 0.974).toFixed(1)} 100`} transform="rotate(-90 18 18)" />
      <text x="18" y="21.5" textAnchor="middle">{`${p}%`}</text>
    </svg>
  );
}

const GARM = GARM_SEED as Record<"polo" | "hood" | "pants" | "tee", string>;
/** A garment outline that suits the lot's name. */
const garmentOf = (name: string): keyof typeof GARM =>
  /hood|sweat|jacket|coat|sleepwear|худи|куртк/i.test(name) ? "hood" : /trouser|jean|pant|chino|short|legging|брюк|джинс/i.test(name) ? "pants" : /polo|поло/i.test(name) ? "polo" : "tee";

/** Thumbnail of a lot: a garment outline on a colour of its own. */
export function LotImg({ l, size = 52 }: { l: Pick<Lot, "code" | "name">; size?: number }) {
  const hue = hsh(l.code) % 360;
  const style = { "--h": String(hue), width: size, height: size } as CSSProperties;
  return (
    <span className="ltimg" style={style}>
      <svg viewBox="0 0 24 24">
        <path d={GARM[garmentOf(l.name)]} fill={`hsl(${(hue + 150) % 360} 45% 62%)`} stroke="#CBFFFC" strokeWidth=".8" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/** The cover illustration of an order: a factory on a colour of its own. */
export function Cover({ hue = 170 }: { hue?: number }) {
  const c1 = `hsl(${hue} 45% 22%)`;
  const c2 = `hsl(${(hue + 40) % 360} 50% 12%)`;
  const a = `hsl(${(hue + 150) % 360} 60% 70%)`;
  const b = "#86DFCC";
  const id = `cov${hue}`;
  return (
    <svg viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={c1} />
          <stop offset="1" stopColor={c2} />
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill={`url(#${id})`} />
      <path d="M0 120h800" stroke="#fff" strokeOpacity=".06" />
      <rect x="120" y="200" width="560" height="200" rx="6" fill={b} opacity=".3" />
      <path d="M120 200l80-60v60l80-60v60l80-60v60h320" fill="none" stroke={b} strokeWidth="5" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <rect key={i} x={150 + i * 88} y="250" width="56" height="44" rx="4" fill={a} opacity=".6" />
      ))}
      <rect x="370" y="330" width="70" height="70" fill={c2} />
    </svg>
  );
}

/** How far a report is confirmed. */
export function LvlBadge({ n }: { n: number }) {
  return <span className={`lvl l${n}`}>{n ? `Level ${n} · ${LEVELS[n]}` : LEVELS[0]}</span>;
}

/** The tracker of the 11 stages of a lot. A stage with an open discrepancy is marked. */
export function OtTrack({ l, big, sel, hrefOf }: { l: Lot; big?: boolean; sel?: number; hrefOf: (i: number) => string }) {
  return (
    <ol className={cx("otk", big && "big")}>
      {STAGES.map((n, i) => {
        const state = i < l.stage ? "done" : i === l.stage ? "cur" : "";
        return (
          <li key={i} className={cx(state, sel === i && "sel", l.disputed.includes(i) && "disc") || undefined}>
            <Link href={hrefOf(i)} aria-label={n + (i < l.stage ? ", done" : i === l.stage ? ", current" : "")}>
              <b>{i < l.stage ? <Icon name="check2" /> : i + 1}</b>
              <span>{n}</span>
              <small>{i < l.stage ? shortDay(l.fact[i]) : shortDay(l.plan[i])}</small>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

/** Whether a lot runs late: the stage it is at should have ended before today. */
export const isLate = (l: Lot, todayIs: string) => l.stage < STAGE_COUNT && Boolean(l.plan[l.stage]) && l.plan[l.stage] < todayIs;

/** Key/value grid with three columns. */
export function Kv3({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <div className="kv" style={{ gridTemplateColumns: "repeat(3,minmax(0,1fr))" }}>
      {rows.map((x, i) => (
        <div key={i}>
          <span>{x[0]}</span>
          <b>{x[1]}</b>
        </div>
      ))}
    </div>
  );
}

/** A report table: numbers right-aligned and formatted. */
export function Tb({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="scroll">
      <table className="stack">
        <thead>
          <tr>
            {head.map((x, i) => (
              <th key={i} className={rows.length && typeof rows[0][i] === "number" ? "r" : undefined}>
                {x}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((rw, i) => (
            <tr key={i}>
              {rw.map((v, j) => (
                <td key={j} className={typeof v === "number" ? "r num" : undefined} data-l={head[j]}>
                  {typeof v === "number" ? fmt(v) : v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
