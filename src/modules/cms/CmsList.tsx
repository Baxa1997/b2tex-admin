"use client";
/**
 * List of a content collection (the prototype's cmCfg + cmList) and its
 * "New …" button (cmNewBtn).
 *
 *   <Page title="News" actions={<CmsNewButton cmsKey="news" />}>
 *     <CmsList cmsKey="news" />
 *   </Page>
 *
 * Columns: the title field (with the id), then every field marked "show in
 * table" — module fields and custom fields from Settings · Content.
 */
import { useMemo } from "react";
import { useCms, CMS_MODELS, type CmsItem, type CmsKey } from "@/core/store/cms";
import { Icon, ListView, Pill, type Column, type ListConfig, type ListMode } from "@/ui";
import { openCmsEdit } from "./CmsEditDialog";
import { useCmsCtx } from "./ctx";
import { cmShow, useCmsFields } from "./fields";
import { CMS_TONE, statusOf, str, titleOf } from "./helpers";
import { CMS_EXTRAS } from "./models";

/** `noHead`: the page's tab already names the list (see ListView). */
export function CmsList({ cmsKey, noHead }: { cmsKey: CmsKey; noHead?: boolean }) {
  const items = useCms((s) => s.items[cmsKey]);
  const fields = useCmsFields(cmsKey);
  const ctx = useCmsCtx();

  const config = useMemo<ListConfig<CmsItem>>(() => {
    const M = CMS_MODELS[cmsKey];
    const X = CMS_EXTRAS[cmsKey];
    const tone = (x: CmsItem) => CMS_TONE[cmsKey](x[M.sk]);
    const titleLabel = M.f.find((f) => f[0] === M.tk)?.[1] || "Title";
    const cols: Column<CmsItem>[] = [
      {
        label: titleLabel,
        render: (x) => (
          <>
            <b>{titleOf(cmsKey, x)}</b>
            <div className="sm mut">{x.id}</div>
          </>
        ),
        hideInDetail: true,
      },
      ...fields
        .filter((f) => f.tbl && f.k !== M.tk)
        .map((f) => ({ label: f.n, render: (x: CmsItem) => cmShow(x, f, cmsKey), className: f.t === "number" ? "r num" : "" })),
    ];
    return {
      key: "cm-" + cmsKey,
      head: M.head,
      defaultMode: M.def as ListMode | undefined,
      modes: M.modes as ListMode[] | undefined,
      dateLabel: M.dlab || "Date",
      items,
      title: (x) => titleOf(cmsKey, x),
      sub: X.sub ? (x) => X.sub!(x) : undefined,
      date: (x) => (M.dk ? str(x[M.dk]) : "") || undefined,
      start: (x) => (M.d0k ? str(x[M.d0k]) : "") || undefined,
      calDate: M.cdk ? (x) => str(x[M.cdk!]) || undefined : undefined,
      group: (x) => str(M.gk ? x[M.gk] : x[M.sk]),
      groups: M.gk ? M.gopts : M.st,
      tone,
      status: (x) => <Pill tone={tone(x)}>{statusOf(cmsKey, x)}</Pill>,
      cardKv: X.bkv ? (x) => X.bkv!(x, ctx) : undefined,
      empty: "Nothing here yet. Use “New” to add the first record.",
      cols,
    };
  }, [cmsKey, items, fields, ctx]);

  return <ListView config={config} noHead={noHead} />;
}

/** "New …" button opening the create dialog (the prototype's cmNewBtn). */
export function CmsNewButton({ cmsKey, label }: { cmsKey: CmsKey; label?: string }) {
  return (
    <button className="btn m" type="button" onClick={() => openCmsEdit(cmsKey)}>
      <Icon name="plus" /> {label || `New ${CMS_MODELS[cmsKey].l.toLowerCase()}`}
    </button>
  );
}
