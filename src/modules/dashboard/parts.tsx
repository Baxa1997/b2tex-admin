"use client";
/** Pieces the three dashboards share. */
import type { ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/ui";
import { placeOf, type Exhibition } from "@/data/exhibitions";
import { today } from "@/data/orders";
import { usd } from "@/lib/format";
import { range } from "@/modules/events/parts";

/** One line of a dashboard list: an icon, a title with a second line, an optional figure, and where it leads. */
export function Line({ icon, title, sub, figure, href }: { icon: string; title: ReactNode; sub?: ReactNode; figure?: ReactNode; href?: string }) {
  const body = (
    <>
      <div className="ico">
        <Icon name={icon} />
      </div>
      <div className="tx">
        <b>{title}</b>
        {sub ? <span>{sub}</span> : null}
      </div>
      {figure != null ? <b className="num">{figure}</b> : null}
    </>
  );
  return href ? (
    <Link className="li" href={href} style={{ textDecoration: "none", color: "inherit" }}>
      {body}
    </Link>
  ) : (
    <div className="li">{body}</div>
  );
}

/** "Total value $7,400": the money is not translated. */
export const totalValue = (value: number): ReactNode => (
  <>
    {"Total value"} <bdi data-noi18n>{usd(value)}</bdi>
  </>
);

/** The nearest exhibitions of the calendar that have not ended (the calendar comes sorted by start day). */
export function nextExhibitions(all: Exhibition[] | undefined, n: number): Exhibition[] {
  const day = today();
  return (all ?? []).filter((x) => x.status === "published" && x.endsOn >= day).slice(0, n);
}

/** An exhibition as a dashboard line: its name, its days and its place. */
export const ExhibitionLine = ({ x, href }: { x: Exhibition; href: string }) => (
  <Line
    icon="event"
    href={href}
    title={<bdi data-noi18n>{x.name}</bdi>}
    sub={
      <>
        <span className="num">{range(x)}</span>
        {" · "}
        <bdi data-noi18n>{placeOf(x)}</bdi>
      </>
    }
  />
);
