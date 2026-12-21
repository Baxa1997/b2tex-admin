"use client";
/**
 * Admin → News (/admin/news): every article, on a board by status or in a
 * table. Staff write an article in up to three languages, publish it for
 * manufacturers and buyers, take it back to a draft, archive or delete it.
 * /admin/news/{code} shows the article as readers get it, per language.
 *
 * Data: GET and POST /api/news; GET, POST and DELETE /api/news/{code}.
 */
import { useMemo, useState } from "react";
import { CONTENT_LANGS, LANG_NAME, type ContentLang } from "@/data/content";
import { ARTICLE_STATUS, ARTICLE_STATUSES, CATEGORY_NAME, completeness, type ArticleAnswer, type ArticleCard, type NewsList } from "@/data/news";
import { api, messageOf, useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { openModal, toast } from "@/core/store/ui";
import { DetailPage, Icon, ListView, LoadError, Loading, Note, Page, Tabs, type ListConfig } from "@/ui";
import { fmt } from "@/lib/format";
import { ConfirmDialog, day, typed } from "@/modules/companies/real";
import { ArticleDialog } from "./ArticleDialog";
import { ArticleBody, StatusPill, languagesOf, titleOf, useScreenLang } from "./parts";

/** The article as readers get it, one language at a time. */
function ArticleText({ code }: { code: string }) {
  const lang = useScreenLang();
  const { data, error, reload } = useApi<ArticleAnswer>(`/api/news/${encodeURIComponent(code)}`);
  const [tab, setTab] = useState<ContentLang | "">("");
  if (!data) return error ? <LoadError error={error} reload={reload} /> : <Loading />;
  const texts = data.article.texts;
  const written = CONTENT_LANGS.filter((l) => texts[l]);
  const shown = (tab && texts[tab] ? tab : (written.find((l) => l === lang) ?? written[0])) as ContentLang | undefined;
  const t = shown ? texts[shown] : undefined;
  const { partial } = completeness(texts);
  return (
    <div className="card">
      <div className="ch">
        <h3>Article</h3>
        {t ? (
          <span className="sm mut">
            <span className="num">{t.minutes}</span> min read
          </span>
        ) : null}
      </div>
      {written.length > 1 ? <Tabs value={shown ?? ""} onChange={(v) => setTab(CONTENT_LANGS.find((l) => l === v) ?? "")} tabs={written.map((l) => ({ id: l as string, label: LANG_NAME[l] }))} /> : null}
      {partial.length ? <Note style={{ marginBottom: 12 }}>A language that is started must be finished before the article can be published: each needs a title, a lead and the text.</Note> : null}
      {t ? (
        <div className="nart" style={{ margin: 0, padding: 0 }}>
          <h2 data-noi18n style={{ marginTop: 0 }}>
            {t.title || "—"}
          </h2>
          <p className="nlead" data-noi18n>
            {t.lead}
          </p>
          <ArticleBody body={t.body} />
        </div>
      ) : (
        <p className="mut">Nothing is written yet.</p>
      )}
    </div>
  );
}

export default function AdminNews() {
  const { rest, go } = useRoute();
  const lang = useScreenLang();
  const { data, error, reload, setData } = useApi<NewsList>("/api/news");
  // Bumped after every change, so the article text on the page is read again.
  const [rev, setRev] = useState(0);
  const items = data?.articles;

  const config = useMemo<ListConfig<ArticleCard>>(() => {
    const changed = () => {
      setRev((r) => r + 1);
      void reload();
    };
    const act = async (x: ArticleCard, action: "publish" | "unpublish" | "archive", done: string) => {
      try {
        await api<ArticleAnswer>(`/api/news/${x.code}`, { body: { action } });
        toast(done);
      } catch (e) {
        toast(messageOf(e));
      }
      changed();
    };
    const remove = async (x: ArticleCard) => {
      try {
        const answer = await api<NewsList>(`/api/news/${x.code}`, { method: "DELETE" });
        go("news");
        setData(answer);
        toast("Article deleted");
      } catch (e) {
        toast(messageOf(e));
        void reload();
      }
    };
    const title = (x: ArticleCard) => <bdi data-noi18n>{titleOf(x, lang)}</bdi>;
    const statusName = (x: ArticleCard) => ARTICLE_STATUS[x.status][0];

    return {
      key: "anews",
      items: items ?? [],
      id: (x) => x.code,
      title,
      titleText: (x) => titleOf(x, lang),
      titleTyped: true,
      sub: (x) => (
        <>
          {CATEGORY_NAME[x.category]}
          {" · "}
          <bdi data-noi18n>{x.author}</bdi>
        </>
      ),
      status: (x) => StatusPill({ x }),
      tone: (x) => ARTICLE_STATUS[x.status][1],
      group: statusName,
      groups: ARTICLE_STATUSES.map((s) => ARTICLE_STATUS[s][0]),
      date: (x) => x.publishedAt.slice(0, 10) || undefined,
      dateLabel: "Publish date",
      defaultMode: "board",
      modes: ["table", "board"],
      empty: "No articles yet. Write the first one.",
      cardKv: (x) => [
        ["Category", CATEGORY_NAME[x.category]],
        ["Readers", fmt(x.views)],
      ],
      cols: [
        {
          label: "Title",
          typed: true,
          text: (x) => titleOf(x, lang),
          render: (x) => (
            <>
              <b data-noi18n>{titleOf(x, lang)}</b>
              <div className="sm mut" data-noi18n>
                {x.code}
              </div>
            </>
          ),
        },
        { label: "Category", render: (x) => CATEGORY_NAME[x.category] },
        { label: "Author", typed: true, text: (x) => x.author, render: (x) => typed(x.author) },
        { label: "Languages", text: (x) => languagesOf(x.texts), render: (x) => <span data-noi18n>{languagesOf(x.texts)}</span> },
        // No text for a draft, so the dates do not become a filter of their own.
        { label: "Publish date", text: (x) => (x.publishedAt ? x.publishedAt.slice(0, 10) : ""), render: (x) => (x.publishedAt ? day(x.publishedAt) : "—"), className: "num" },
        { label: "Readers", render: (x) => fmt(x.views), className: "r num" },
        { label: "Likes", render: (x) => fmt(x.likes), className: "r num" },
        { label: "Status", render: (x) => <StatusPill x={x} />, text: statusName },
      ],
      detail: {
        title,
        kv: (x) => [
          ["Category", CATEGORY_NAME[x.category]],
          ["Author", typed(x.author)],
          ["Languages", <span key="l" data-noi18n>{languagesOf(x.texts) || "—"}</span>],
          ["Publish date", x.publishedAt ? day(x.publishedAt) : "—"],
          ["Readers", fmt(x.views)],
          ["Likes", fmt(x.likes)],
          ["Added by", typed(x.addedBy)],
          ["Last changed by", typed(x.changedBy)],
        ],
        top: (x) =>
          x.status === "draft" ? (
            <Note>This is a draft: only B2Tex staff see it. Publish it to show it to manufacturers and buyers.</Note>
          ) : x.status === "archived" ? (
            <Note>This article is archived: readers do not see it. Publish it to show it again.</Note>
          ) : null,
        extra: (x) => <ArticleText key={`${x.code}:${rev}`} code={x.code} />,
        noActivity: true,
        actions: (x) => (
          <>
            <button className="btn" type="button" onClick={() => openModal(<ArticleDialog code={x.code} lang={lang} onDone={changed} />, { wide: true })}>
              <Icon name="edit" /> Edit
            </button>
            {x.status === "published" ? (
              <button className="btn" type="button" onClick={() => act(x, "unpublish", "Back to draft")}>
                Unpublish
              </button>
            ) : (
              <button className="btn m" type="button" onClick={() => act(x, "publish", "Article published")}>
                Publish
              </button>
            )}
            {x.status !== "archived" ? (
              <button className="btn" type="button" onClick={() => act(x, "archive", "Article archived")}>
                Move to archive
              </button>
            ) : null}
            <button
              className="btn r"
              type="button"
              onClick={() =>
                openModal(
                  <ConfirmDialog title="Delete article" action="Delete" onConfirm={() => void remove(x)}>
                    The article is deleted for good, with its readers and likes. To hide it from readers and keep it, archive it instead.
                  </ConfirmDialog>
                )
              }
            >
              Delete
            </button>
          </>
        ),
      },
    };
  }, [items, lang, rev, reload, setData, go]);

  if (!items)
    return (
      <Page live title="News">
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );
  if (rest[0]) return <DetailPage live config={config} id={rest[0]} />;
  return (
    <Page
      live
      title="News"
      sub="Articles for manufacturers and buyers. A draft is seen by staff only; a published article appears in the News of both panels."
      actions={
        <button
          className="btn m"
          type="button"
          onClick={() =>
            openModal(
              <ArticleDialog
                lang={lang}
                onDone={(code, articles) => {
                  if (articles) setData({ articles });
                  else void reload();
                  if (code) go("news", code);
                }}
              />,
              { wide: true }
            )
          }
        >
          <Icon name="plus" /> New article
        </button>
      }
    >
      <ListView config={config} />
    </Page>
  );
}
