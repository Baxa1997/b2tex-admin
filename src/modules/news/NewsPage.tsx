"use client";
/**
 * News for the maker and buyer panels (/maker/news, /buyer/news): the feed of
 * published articles with category tabs, the reader's saved ones and "Most
 * read". /{role}/news/{code} shows the article.
 *
 * An article is shown in the language of the screen when it is written in it,
 * otherwise in the first language it has (marked with a tag). Opening one
 * counts its reader once.
 *
 * Data: GET /api/news, GET /api/news/{code}; POST /api/news/{code} { like | bookmark }.
 */
import { useState } from "react";
import Link from "next/link";
import { Icon, LoadError, Loading, Page, Tabs } from "@/ui";
import { api, messageOf, useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { toast, useTab } from "@/core/store/ui";
import { ARTICLE_CATEGORIES, CATEGORY_NAME, type ArticleAnswer, type ArticleCard, type NewsList } from "@/data/news";
import { cx, fd, fmt, hsh } from "@/lib/format";
import { Scene } from "./Scene";
import { ArticleBody, LangTag, useScreenLang, versionOf } from "./parts";

const SAVED = "saved";
const day = (x: { publishedAt: string }) => fd(x.publishedAt.slice(0, 10));
const scene = (x: { category: string; code: string }) => <Scene k={ARTICLE_CATEGORIES.findIndex((c) => c === x.category) + 1} hue={hsh(x.code) % 360} />;

/** Author initials avatar. */
function Av({ name }: { name: string }) {
  return (
    <span className="nav0" data-noi18n>
      {name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 2)}
    </span>
  );
}

function Byline({ x }: { x: ArticleCard }) {
  return (
    <div className="nby">
      <Av name={x.author} />
      <span data-noi18n>{x.author}</span>
      <i>·</i>
      <span className="num">{day(x)}</span>
    </div>
  );
}

const ReadTime = ({ minutes }: { minutes: number }) => (
  <span className="sm mut">
    <span className="num">{minutes}</span> min read
  </span>
);

export default function NewsPage() {
  const { rest } = useRoute();
  const { data, error, reload } = useApi<NewsList>("/api/news");
  if (rest[0]) return <ArticlePage code={rest[0]} feed={data?.articles ?? []} onChange={reload} />;
  if (!data)
    return (
      <Page live title="News">
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );
  return <Feed articles={data.articles} />;
}

function Feed({ articles }: { articles: ArticleCard[] }) {
  const { link } = useRoute();
  const lang = useScreenLang();
  const [t, setT] = useTab("ncat", "");
  const saved = articles.filter((x) => x.saved);
  const it = articles.filter((x) => (t === SAVED ? x.saved : !t || x.category === t));
  const top = [...articles]
    .filter((x) => x.views > 0)
    .sort((a, b) => b.views - a.views)
    .slice(0, 4);
  const [first, ...others] = it;
  const v = (x: ArticleCard) => versionOf(x.texts, lang);
  const firstText = first ? v(first) : null;

  return (
    <Page live title="News">
      <Tabs
        value={t}
        onChange={setT}
        tabs={[{ id: "", label: "For you" }, ...ARTICLE_CATEGORIES.map((c) => ({ id: c as string, label: CATEGORY_NAME[c] })), { id: SAVED, label: "Saved articles", count: saved.length || undefined }]}
      />
      <div className="nwrap">
        <div className="nfeed">
          {first && firstText ? (
            <Link className="nfeat" href={link("news", first.code)}>
              <span className="nthumb">{scene(first)}</span>
              <div>
                <Byline x={first} />
                <h2 data-noi18n>{firstText.text.title}</h2>
                <p data-noi18n>{firstText.text.lead}</p>
                <div className="nft">
                  <span className="pill">{CATEGORY_NAME[first.category]}</span>
                  <LangTag of={firstText.lang} screen={lang} />
                  <ReadTime minutes={firstText.text.minutes} />
                </div>
              </div>
            </Link>
          ) : (
            <div className="card empty">{t === SAVED ? "You have not saved any article yet. Press Save on an article to keep it here." : articles.length ? "No articles in this category yet" : "No articles yet"}</div>
          )}
          {others.map((x) => {
            const text = v(x);
            return text ? (
              <Link key={x.code} className="nrow" href={link("news", x.code)}>
                <div className="ntx">
                  <Byline x={x} />
                  <h3 data-noi18n>{text.text.title}</h3>
                  <p data-noi18n>{text.text.lead}</p>
                  <div className="nft">
                    <span className="pill">{CATEGORY_NAME[x.category]}</span>
                    <LangTag of={text.lang} screen={lang} />
                    <ReadTime minutes={text.text.minutes} />
                    <span className="sm mut">
                      <Icon name="eye" />
                      <span className="num">{fmt(x.views)}</span>
                    </span>
                  </div>
                </div>
                <span className="nthumb">{scene(x)}</span>
              </Link>
            ) : null;
          })}
        </div>
        <aside className="nside">
          {top.length ? (
            <>
              <h4>Most read</h4>
              <div>
                {top.map((x, i) => (
                  <Link key={x.code} className="ntop" href={link("news", x.code)}>
                    <b className="num">{`0${i + 1}`}</b>
                    <div>
                      <div className="nby">
                        <Av name={x.author} />
                        <span data-noi18n>{x.author}</span>
                      </div>
                      <span data-noi18n>{v(x)?.text.title}</span>
                    </div>
                  </Link>
                ))}
              </div>
            </>
          ) : null}
          <h4>Topics</h4>
          <div className="chips">
            {ARTICLE_CATEGORIES.map((c) => (
              <button key={c} type="button" className={cx("chip", t === c && "on")} onClick={() => setT(c)}>
                {CATEGORY_NAME[c]}
              </button>
            ))}
          </div>
          <p className="sm mut" style={{ marginTop: 16 }}>
            Articles are written by the B2Tex editorial team, the legal desk and partner academies.
          </p>
        </aside>
      </div>
    </Page>
  );
}

function ArticlePage({ code, feed, onChange }: { code: string; feed: ArticleCard[]; onChange: () => void }) {
  const { link } = useRoute();
  const lang = useScreenLang();
  const { data, error, reload, setData } = useApi<ArticleAnswer>(`/api/news/${encodeURIComponent(code)}`);
  const [busy, setBusy] = useState(false);
  const x = data?.article;
  const back = (
    <Link className="btn s" href={link("news")}>
      <Icon name="arrow" /> All news
    </Link>
  );
  const shown = x ? versionOf(x.texts, lang) : null;
  if (!x || !shown)
    return (
      <Page live bare>
        <article className="nart">
          {back}
          <div style={{ marginTop: 22 }}>{error ? <LoadError error={error} reload={reload} /> : <Loading />}</div>
        </article>
      </Page>
    );

  const mark = async (action: "like" | "bookmark", on: boolean, done: string) => {
    if (busy) return;
    setBusy(true);
    try {
      setData(await api<ArticleAnswer>(`/api/news/${x.code}`, { body: { action, on } }));
      // The feed behind this page shows the same marks and totals.
      onChange();
      if (done) toast(done);
    } catch (e) {
      toast(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast("Link copied");
    } catch {
      toast("Could not copy the link. Copy it from the address bar.");
    }
  };
  const more = feed.filter((n) => n.code !== x.code).slice(0, 3);
  const t = shown.text;

  return (
    <Page live bare>
      <article className="nart">
        {back}
        <div className="nft" style={{ marginTop: 22 }}>
          <span className="pill">{CATEGORY_NAME[x.category]}</span>
          <LangTag of={shown.lang} screen={lang} />
        </div>
        <h1 data-noi18n>{t.title}</h1>
        <p className="nlead" data-noi18n>
          {t.lead}
        </p>
        <div className="nby big">
          <Av name={x.author} />
          <div>
            <b data-noi18n>{x.author}</b>
            <span className="sm mut">
              <span className="num">{t.minutes}</span> min read · <span className="num">{day(x)}</span>
            </span>
          </div>
        </div>
        <div className="nbar">
          <button className={cx("btn s", x.liked && "on")} type="button" aria-pressed={x.liked} aria-label="Like" disabled={busy} onClick={() => mark("like", !x.liked, "")}>
            <Icon name="star" />
            <span className="num">{fmt(x.likes)}</span>
          </button>
          <button className={cx("btn s", x.saved && "on")} type="button" aria-pressed={x.saved} disabled={busy} onClick={() => mark("bookmark", !x.saved, x.saved ? "Removed from your saved articles" : "Saved. Find it under Saved articles.")}>
            <Icon name="doc" />
            <span>{x.saved ? "Saved" : "Save"}</span>
          </button>
          <button className="btn s" type="button" onClick={share}>
            <Icon name="send" />
            <span>Share</span>
          </button>
          <span className="sm mut" style={{ marginLeft: "auto", display: "inline-flex", gap: 5, alignItems: "center" }}>
            <Icon name="eye" />
            <span className="num">{fmt(x.views)}</span>
          </span>
        </div>
        <div className="ncover">{scene(x)}</div>
        <ArticleBody body={t.body} />
        {more.length ? (
          <div className="nmore">
            <h4>More from B2Tex news</h4>
            {more.map((n) => {
              const text = versionOf(n.texts, lang);
              return text ? (
                <Link key={n.code} className="nrow" href={link("news", n.code)}>
                  <div className="ntx">
                    <Byline x={n} />
                    <h3 data-noi18n>{text.text.title}</h3>
                    <div className="nft">
                      <span className="pill">{CATEGORY_NAME[n.category]}</span>
                      <ReadTime minutes={text.text.minutes} />
                    </div>
                  </div>
                  <span className="nthumb">{scene(n)}</span>
                </Link>
              ) : null;
            })}
          </div>
        ) : null}
      </article>
    </Page>
  );
}
