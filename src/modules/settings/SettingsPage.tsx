"use client";
/**
 * Admin → Settings, /admin/settings/{table} (the prototype's V.settings).
 * Reference tables and system configuration in a side menu grouped by each
 * table's `g`. Flat tables have create / edit / delete, directories and
 * stages are trees, and some entries are pages of their own: custom fields,
 * roles and access, and the tender TZ templates editor (tenders module).
 * Without a table in the URL the first table opens.
 */
import { Fragment, useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Icon, Loading, Page } from "@/ui";
import { sameId, useRoute } from "@/core/route";
import { useSettings, type SettingsRow } from "@/core/store/settings";
import { useLog } from "@/core/store/log";
import { useListPrefs } from "@/core/store/ui";
import { FlatTable, openCrud } from "./FlatTable";
import { TreeTable, openNodeEdit } from "./TreeTable";
import { CustomFields } from "./CustomFields";
import { RolesAccess } from "./RolesAccess";
import { TokenStats } from "./TopCards";
import { STANDARD, loadStandard } from "./standard";
import { toggleAll } from "./store";

const TzTemplatesSettings = dynamic(() => import("@/modules/tenders/TzTemplatesSettings"), {
  loading: () => <Loading />,
});

/** Entries rendered by their own page instead of the table (the prototype's `render`). */
const PAGES: Record<string, () => ReactNode> = {
  cfields: () => <CustomFields />,
  roles: () => <RolesAccess />,
  tztpl: () => <TzTemplatesSettings />,
};

/** Cards shown above a table (the prototype's `top`). */
const TOPS: Record<string, () => ReactNode> = {
  tokrules: () => <TokenStats />,
};

export default function SettingsPage() {
  const { rest, link } = useRoute();
  const tables = useSettings((s) => s.tables);
  const log = useLog((s) => s.entries);
  const keys = Object.keys(tables);
  const m = keys.find((k) => sameId(rest[0], k)) ?? keys[0];
  const M = tables[m];
  const qk = "set-" + m;
  const raw = useListPrefs((s) => s.query[qk] ?? "");
  const setQuery = useListPrefs((s) => s.setQuery);
  const q = raw.toLowerCase().trim();
  const groups = [...new Set(keys.map((k) => tables[k].g))];
  const page = PAGES[m] as (() => ReactNode) | undefined;
  // The audit log is written by the system: its rows are the shared log.
  const rows = m === "auditlog" ? (log as unknown as SettingsRow[]) : M.r;

  // The audit standard is kept in the backend: load it when its table is opened.
  const [standard, setStandard] = useState<{ ready: boolean; error: string }>({ ready: false, error: "" });
  useEffect(() => {
    if (m !== STANDARD) return;
    let on = true;
    void loadStandard().then((error) => on && setStandard({ ready: !error, error }));
    return () => {
      on = false;
    };
  }, [m]);
  const waiting = m === STANDARD && !standard.ready;

  return (
    <Page title="Settings" sub="Reference data and configuration. Directories and stages are trees; other tables support create, edit and delete.">
      <div className="setg">
        <nav className="card setnav" aria-label="Settings categories">
          {groups.map((g) => (
            <Fragment key={g}>
              <div className="grp" style={{ marginTop: 6 }}>
                {g}
              </div>
              <div className="nav">
                {keys
                  .filter((k) => tables[k].g === g)
                  .map((k) => (
                    <Link key={k} href={link("settings", k)} className={k === m ? "on" : undefined} aria-current={k === m ? "page" : undefined}>
                      {tables[k].l}
                    </Link>
                  ))}
              </div>
            </Fragment>
          ))}
        </nav>
        <section style={{ minWidth: 0 }}>
          {TOPS[m]?.()}
          {page ? null : (
            <div className="lbar">
              <h3 style={{ marginRight: "auto" }}>
                {M.l} <span className="sm mut">{`· ${M.g}`}</span>
              </h3>
              <label className="lsrch">
                <Icon name="search" />
                <input id="setq" value={raw} placeholder="Search" aria-label={`Search ${M.l}`} onChange={(e) => setQuery(qk, e.target.value)} />
              </label>
              {M.tree ? (
                <>
                  <button className="btn" type="button" onClick={() => toggleAll(m)}>
                    Expand / collapse
                  </button>
                  <button className="btn m" type="button" onClick={() => openNodeEdit(m, { p: null })}>
                    <Icon name="plus" /> {M.levels?.[0]}
                  </button>
                </>
              ) : M.ro ? null : (
                <button className="btn m" type="button" onClick={() => openCrud(m, -1)}>
                  <Icon name="plus" /> Add
                </button>
              )}
            </div>
          )}
          {M.note ? (
            <p className="sm mut" style={{ margin: "-4px 0 12px" }}>
              {M.note}
            </p>
          ) : null}
          {waiting ? (
            standard.error ? (
              <div className="card empty" role="alert">
                {standard.error}
              </div>
            ) : (
              <Loading kind="page" />
            )
          ) : page ? (
            page()
          ) : M.tree ? (
            <TreeTable m={m} q={q} />
          ) : (
            <FlatTable m={m} rows={rows} q={q} />
          )}
          {page || waiting ? null : (
            <p className="sm mut" style={{ marginTop: 10 }}>
              {`${rows.length} records${M.ro ? " · read only, written by the system" : ""}`}
            </p>
          )}
        </section>
      </div>
    </Page>
  );
}
