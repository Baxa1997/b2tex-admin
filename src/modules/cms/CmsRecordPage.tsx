"use client";
/**
 * Record card of a content collection (the prototype's cmCfg().page + apage):
 * header with avatar, badges, meta, stats and actions (status, Edit, extra
 * actions, Delete); tabs Details, the collection's own tabs, History.
 *
 *   if (rest[0]) return <CmsDetail keys={["hunt", "cvs"]} id={rest[0]} />;
 *
 * `keys` are the collections shown on the view; the id is looked up in each.
 */
import { useEffect } from "react";
import Link from "next/link";
import { useCms, CMS_MODELS, type CmsKey } from "@/core/store/cms";
import { toast } from "@/core/store/ui";
import { sameId } from "@/core/route";
import { navLabel } from "@/core/nav";
import { Icon, KvCard, Page, RecordPage, SimpleTable, StatusSelect, type RecordTab } from "@/ui";
import { dt, fd } from "@/lib/format";
import { ensureChildTables, setCmsStatus } from "./actions";
import { openCmsDelete, openCmsEdit } from "./CmsEditDialog";
import { useCmsCtx } from "./ctx";
import { cmShow, useCmsFields } from "./fields";
import { CMS_VIEW, cmsHref, justDeleted, statusOf, str, titleOf } from "./helpers";
import { CMS_EXTRAS } from "./models";

type HistRow = [string, string, string];

export function CmsDetail({ keys, id }: { keys: CmsKey[]; id: string }) {
  const items = useCms((s) => s.items);
  for (const k of keys) {
    const i = items[k].findIndex((x) => sameId(id, x.id));
    if (i > -1) return <CmsRecordPage key={k} cmsKey={k} index={i} />;
  }
  // Just deleted: stay blank while the list page loads.
  if (justDeleted(id, sameId)) return null;
  const view = CMS_VIEW[keys[0]];
  return (
    <Page
      eyebrow={
        <Link className="back" href={cmsHref(keys[0])}>
          {`← ${navLabel("admin", view)}`}
        </Link>
      }
      title="Item not found"
      sub="It may have been removed or renamed."
    />
  );
}

function CmsRecordPage({ cmsKey, index }: { cmsKey: CmsKey; index: number }) {
  const M = CMS_MODELS[cmsKey];
  const X = CMS_EXTRAS[cmsKey];
  const items = useCms((s) => s.items[cmsKey]);
  const fields = useCmsFields(cmsKey);
  const ctx = useCmsCtx();
  const x = items[index];

  // Records created elsewhere get their child tables on first open (the prototype's cmRel).
  useEffect(() => {
    ensureChildTables(cmsKey, x);
  }, [cmsKey, x]);

  const st = statusOf(cmsKey, x);
  const pv = items[index - 1];
  const nx = items[index + 1];
  const start = M.d0k ? str(x[M.d0k]) : "";
  const due = M.dk ? str(x[M.dk]) : "";
  const created: HistRow = [fd(start || due || dt(0)), "System", "Record created"];
  const hist: HistRow[] = [...((x.hist as HistRow[] | undefined) || []), created];

  const tabs: RecordTab[] = [
    { id: "info", label: "Details", content: <KvCard title={`${M.l} details`} rows={fields.map((f) => [f.n, cmShow(x, f, cmsKey)])} /> },
    ...(X.tabs ? X.tabs(x, ctx) : []),
    {
      id: "hist",
      label: "History",
      content: (
        <div className="card">
          <SimpleTable
            rows={hist}
            cols={[
              { label: "Date", render: (r) => r[0] },
              { label: "Who", render: (r) => r[1] },
              { label: "Event", render: (r) => r[2] },
            ]}
          />
        </div>
      ),
    },
  ];

  return (
    <RecordPage
      tabKey={"cm-" + cmsKey}
      back={cmsHref(cmsKey)}
      backLabel={navLabel("admin", CMS_VIEW[cmsKey])}
      pager={{ prev: pv ? cmsHref(cmsKey, pv.id) : undefined, next: nx ? cmsHref(cmsKey, nx.id) : undefined, index, total: items.length }}
      avatar={X.av ? X.av(x) : <Icon name={M.ico || "doc"} />}
      eyebrow={`${M.l} · ${x.id}`}
      title={titleOf(cmsKey, x)}
      badges={X.badges ? X.badges(x) : null}
      meta={X.meta ? X.meta(x, ctx) : []}
      stats={X.stats ? X.stats(x, ctx) : undefined}
      actions={
        <>
          <StatusSelect
            value={st}
            options={M.st}
            onChange={(v) => {
              setCmsStatus(cmsKey, x.id, v);
              toast(v);
            }}
          />
          <button className="btn m" type="button" onClick={() => openCmsEdit(cmsKey, x.id)}>
            <Icon name="doc" /> Edit
          </button>
          {X.acts ? X.acts(x) : null}
          <button className="btn r" type="button" onClick={() => openCmsDelete(cmsKey, x.id)}>
            <Icon name="x" /> Delete
          </button>
        </>
      }
      tabs={tabs}
    />
  );
}
