"use client";
/**
 * Default detail page for a list item (the prototype's `dpage`): back link,
 * title, status + actions, prev/next, "Details" key/values and Activity.
 *
 *   if (rest[0]) return <DetailPage config={cfg} id={rest[0]} />;
 *   return <Page ...><ListView config={cfg} /></Page>;
 *
 * Customise with config.detail ({ kv, actions, top, extra, side, history }).
 */
import { useState } from "react";
import Link from "next/link";
import type { ListConfig } from "./types";
import { resolve } from "./engine";
import { Page } from "../Page";
import { Kv } from "../basics";
import { useRoute, href as mkHref, sameId } from "@/core/route";
import { navLabel } from "@/core/nav";
import { currentUserName } from "@/core/store/auth";
import { dt, fd } from "@/lib/format";
import { toast } from "@/core/store/ui";

export function DetailPage<T>({ config, id, backLabel, live }: { config: ListConfig<T>; id: string; backLabel?: string; /** The page shows backend data (see <Page live>). */ live?: boolean }) {
  const route = useRoute();
  const c = resolve(config);
  const it = c.items;
  const i = it.findIndex((x) => sameId(id, c.id(x)));
  const back = mkHref(route.role, route.view);
  const label = backLabel || c.head || navLabel(route.role, route.view);
  const linkOf = (x: T) => (c.href ? c.href(x) : mkHref(route.role, route.view, c.id(x)));

  if (i < 0)
    return (
      <Page
        live={live}
        eyebrow={
          <Link className="back" href={back}>
            {`← ${label}`}
          </Link>
        }
        title="Item not found"
        sub="It may have been removed or renamed."
      />
    );

  const x = it[i];
  const pv = it[i - 1];
  const nx = it[i + 1];
  const d = c.detail || {};
  const kv = d.kv ? d.kv(x) : c.cols.filter((k) => !k.hideInDetail).map((k) => [k.label, k.render(x)] as [string, React.ReactNode]);

  return (
    <Page
      live={live}
      eyebrow={
        <>
          <Link className="back" href={back}>
            {`← ${label}`}
          </Link>
          {` · ${c.id(x)}`}
        </>
      }
      title={d.title ? d.title(x) : c.titleText(x)}
      sub={c.sub ? c.sub(x) : undefined}
      actions={
        <>
          {c.status(x)}
          {d.actions ? d.actions(x) : null}
          <PrevNext prev={pv ? linkOf(pv) : undefined} next={nx ? linkOf(nx) : undefined} index={i} total={it.length} />
        </>
      }
    >
      <div className="g g-73">
        <div className="g" style={{ alignContent: "start" }}>
          {d.top ? d.top(x) : null}
          <div className="card">
            <h3 style={{ marginBottom: 14 }}>Details</h3>
            <Kv rows={kv} cols={3} />
          </div>
          {d.extra ? d.extra(x) : null}
        </div>
        <div className="g" style={{ alignContent: "start" }}>
          {d.side ? d.side(x) : null}
          {d.noActivity ? null : (
            <Activity
              history={
                d.history
                  ? d.history(x)
                  : [
                      [c.start(x) ? fd(c.start(x)) : fd(c.date(x)), "Created"],
                      [`${c.dateLabel}: ${fd(c.date(x))}`, (c.date(x) || "") < dt(0) ? "Passed" : "Upcoming"],
                      ["Just now", `Opened by ${currentUserName(route.role)}`],
                    ]
              }
            />
          )}
        </div>
      </div>
    </Page>
  );
}

/** ‹ 3 / 12 › pager. */
export function PrevNext({ prev, next, index, total }: { prev?: string; next?: string; index: number; total: number }) {
  return (
    <span className="pn">
      {prev ? (
        <Link className="btn s" href={prev} aria-label="Previous">
          ‹
        </Link>
      ) : (
        <a className="btn s" aria-disabled="true" aria-label="Previous">
          ‹
        </a>
      )}
      <span className="sm mut num">{`${index + 1} / ${total}`}</span>
      {next ? (
        <Link className="btn s" href={next} aria-label="Next">
          ›
        </Link>
      ) : (
        <a className="btn s" aria-disabled="true" aria-label="Next">
          ›
        </a>
      )}
    </span>
  );
}

/** Activity timeline with an internal note box. history rows: [when, what]. */
export function Activity({ history }: { history: [string, string][] }) {
  const [note, setNote] = useState("");
  return (
    <div className="card">
      <h3 style={{ marginBottom: 14 }}>Activity</h3>
      <div className="tline">
        {history.map((r, i) => (
          <div key={i} className="tli">
            <div>
              <b>{r[1]}</b>
              <div className="sm mut">{r[0]}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="fld" style={{ marginTop: 6 }}>
        <label htmlFor="note">Internal note</label>
        <textarea className="in" id="note" placeholder="Visible to your team only" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <button className="btn s" type="button" style={{ marginTop: 10 }} onClick={() => toast("Note saved")}>
        Save note
      </button>
    </div>
  );
}
