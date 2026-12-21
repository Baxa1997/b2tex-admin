"use client";
/**
 * Admin record card (the prototype's `apage`): back link + pager, header card
 * (avatar, eyebrow, title, badges, meta, actions, stats) and tabs — either a
 * tab strip or grouped side navigation when `groups` is given.
 *
 *   <RecordPage
 *     tabKey="maker-card" back={link("manufacturers")} backLabel="Manufacturers"
 *     pager={{ prev, next, index, total }}
 *     avatar="MA" eyebrow="Manufacturer · T-2041" title="Margilan Atlas Textile"
 *     badges={<TierBadge tier="em" />} meta={[["map", "Fergana"]]}
 *     actions={<button className="btn m">Edit</button>}
 *     stats={[["Rating", "4.8"]]}
 *     tabs={[{ id: "info", label: "Details", content: <KvCard .../> }]}
 *   />
 */
import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { Icon } from "./basics";
import { PrevNext } from "./list/DetailPage";
import { Page } from "./Page";
import { useTab } from "@/core/store/ui";

export interface RecordTab {
  id: string;
  label: ReactNode;
  content: ReactNode;
  count?: number | string;
}

/**
 * Sections of a card with a grouped side menu: [group label, tab ids][].
 * The open section is kept under `dt-{tabKey}` (see useTab).
 */
export function SectionTabs({ tabKey, tabs, groups }: { tabKey: string; tabs: RecordTab[]; groups: [string, string[]][] }) {
  const [cur, setCur] = useTab("dt-" + tabKey, tabs[0]?.id, tabs.map((t) => t.id));
  const active = tabs.find((t) => t.id === cur) || tabs[0];
  return (
    <div className="dsub">
      <nav className="dsn" aria-label="Card sections">
        {groups.map((g) => (
          <Fragment key={g[0]}>
            <div className="eb">{g[0]}</div>
            {g[1].map((id) => {
              const t = tabs.find((x) => x.id === id);
              if (!t) return null;
              return (
                <button key={id} type="button" className={id === active?.id ? "on" : undefined} aria-current={id === active?.id} onClick={() => setCur(id)}>
                  <span>{t.label}</span>
                  {t.count != null ? <span className="tc">{t.count}</span> : null}
                </button>
              );
            })}
          </Fragment>
        ))}
      </nav>
      <div className="dtab">{active?.content}</div>
    </div>
  );
}

export function RecordPage({
  tabKey,
  back,
  backLabel,
  pager,
  avatar,
  eyebrow,
  title,
  badges,
  meta,
  actions,
  stats,
  tabs,
  groups,
  afterHead,
  live,
}: {
  tabKey: string;
  back: string;
  backLabel: string;
  pager?: { prev?: string; next?: string; index: number; total: number };
  avatar?: ReactNode;
  eyebrow?: ReactNode;
  title: ReactNode;
  badges?: ReactNode;
  meta?: [string, ReactNode][];
  actions?: ReactNode;
  stats?: [ReactNode, ReactNode][];
  tabs: RecordTab[];
  /** Grouped side navigation: [group label, tab ids][] */
  groups?: [string, string[]][];
  /** Content between the header and the sections (e.g. edits waiting for moderation). */
  afterHead?: ReactNode;
  /** The card shows backend data (see <Page live>). */
  live?: boolean;
}) {
  const [cur, setCur] = useTab("dt-" + tabKey, tabs[0]?.id, tabs.map((t) => t.id));
  const active = tabs.find((t) => t.id === cur) || tabs[0];
  return (
    <Page bare live={live}>
      <div className="dnav">
        <Link className="back" href={back}>
          {`← ${backLabel}`}
        </Link>
        {pager ? <PrevNext {...pager} /> : null}
      </div>
      <section className="card dhead">
        <div className="dh1">
          {avatar ? <div className="dav">{avatar}</div> : null}
          <div className="dtx">
            {eyebrow ? <div className="eb">{eyebrow}</div> : null}
            <h1>{title}</h1>
            <div className="dbadges">{badges}</div>
            <div className="dmeta">
              {(meta || []).map((m, i) => (
                <span key={i}>
                  <Icon name={m[0]} />
                  {m[1]}
                </span>
              ))}
            </div>
          </div>
          <div className="dacts">{actions}</div>
        </div>
        {stats ? (
          <div className="dstats">
            {stats.map((s, i) => (
              <div key={i}>
                <span>{s[0]}</span>
                <b>{s[1]}</b>
              </div>
            ))}
          </div>
        ) : null}
      </section>
      {afterHead}
      {groups ? (
        <SectionTabs tabKey={tabKey} tabs={tabs} groups={groups} />
      ) : (
        <>
          <div className="tabs dtabs" role="tablist">
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={t.id === active?.id} className={t.id === active?.id ? "on" : undefined} onClick={() => setCur(t.id)}>
                {t.label}
                {t.count != null ? (
                  <>
                    {" "}
                    <span className="tc">{t.count}</span>
                  </>
                ) : null}
              </button>
            ))}
          </div>
          <div className="dtab">{active?.content}</div>
        </>
      )}
    </Page>
  );
}
