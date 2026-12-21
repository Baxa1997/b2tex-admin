"use client";
/**
 * The form of a news article, for B2Tex staff: writing a new one or changing
 * one. An article is written in up to three languages; the tabs switch the
 * language being written. A language that is started must be finished (title,
 * lead and text) before the article can be published.
 *
 * Data: POST /api/news; GET and POST /api/news/{code} { action: "save" }.
 */
import { useState } from "react";
import { CONTENT_LANGS, LANG_NAME, type ContentLang } from "@/data/content";
import { ARTICLE_CATEGORIES, ARTICLE_RULES, CATEGORY_NAME, type Article, type ArticleAnswer, type ArticleCard, type ArticleCategory, type ArticleText, type NewsList } from "@/data/news";
import { api, messageOf, useApi } from "@/core/api";
import { closeModal, toast } from "@/core/store/ui";
import { LoadError, Loading, ModalFrame, Select } from "@/ui";
import { cx } from "@/lib/format";
import { FormError } from "@/modules/companies/real";

interface Props {
  /** The article being changed; none when writing a new one. */
  code?: string;
  /** The language tab to start on. */
  lang: string;
  /** Called with the code of the article saved, and for a new one the list with it in. */
  onDone: (code: string, articles?: ArticleCard[]) => void;
}

/** Loads the article to change, then shows the form. */
export function ArticleDialog({ code, lang, onDone }: Props) {
  const { data, error, reload } = useApi<ArticleAnswer>(code ? `/api/news/${encodeURIComponent(code)}` : null);
  if (code && !data) return <ModalFrame title="Edit article">{error ? <LoadError error={error} reload={reload} /> : <Loading />}</ModalFrame>;
  return <ArticleForm article={data?.article} lang={lang} onDone={onDone} />;
}

const EMPTY: ArticleText = { title: "", lead: "", body: "" };

function ArticleForm({ article, lang, onDone }: { article?: Article; lang: string; onDone: Props["onDone"] }) {
  const [category, setCategory] = useState<ArticleCategory>(article?.category ?? ARTICLE_CATEGORIES[0]);
  const [author, setAuthor] = useState(article?.author ?? "");
  const [texts, setTexts] = useState<Record<ContentLang, ArticleText>>(() => {
    const of = (l: ContentLang): ArticleText => ({ title: article?.texts[l]?.title ?? "", lead: article?.texts[l]?.lead ?? "", body: article?.texts[l]?.body ?? "" });
    return { en: of("en"), ru: of("ru"), uz: of("uz") };
  });
  // Start on the language of the screen when writing; on the first language it has when changing.
  const [tab, setTab] = useState<ContentLang>(() => CONTENT_LANGS.find((l) => article?.texts[l]) ?? CONTENT_LANGS.find((l) => l === lang) ?? "en");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const t = texts[tab] ?? EMPTY;
  const started = (l: ContentLang) => Boolean(texts[l].title.trim() || texts[l].lead.trim() || texts[l].body.trim());

  const set = (field: keyof ArticleText, value: string) => {
    setTexts((all) => ({ ...all, [tab]: { ...all[tab], [field]: value } }));
    setError("");
  };

  const save = async () => {
    if (busy) return;
    if (!CONTENT_LANGS.some((l) => texts[l].title.trim())) return setError("Write a title in at least one language.");
    setBusy(true);
    try {
      const body = { category, author, texts };
      if (article) {
        await api<ArticleAnswer>(`/api/news/${article.code}`, { body: { action: "save", ...body } });
        closeModal();
        onDone(article.code);
      } else {
        const answer = await api<NewsList & { code: string }>("/api/news", { body });
        closeModal();
        onDone(answer.code, answer.articles);
      }
      toast(article ? "Article saved" : "Draft saved");
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title={article ? "Edit article" : "New article"}
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" disabled={busy} onClick={save}>
            {article ? "Save" : "Save draft"}
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld">
          <label htmlFor="na-cat">
            Category <em>*</em>
          </label>
          <Select id="na-cat" value={category} onChange={(v) => setCategory(ARTICLE_CATEGORIES.find((c) => c === v) ?? category)} options={ARTICLE_CATEGORIES.map((c): [string, string] => [c, CATEGORY_NAME[c]])} />
        </div>
        <div className="fld">
          <label htmlFor="na-author">Author</label>
          <input className="in" id="na-author" maxLength={ARTICLE_RULES.author} placeholder="B2Tex editorial team" value={author} onChange={(e) => setAuthor(e.target.value)} />
          <div className="sm mut">Shown under the title. Your own name when left empty.</div>
        </div>
        <div className="fld w">
          <label>Language of the text</label>
          <div className="chips">
            {CONTENT_LANGS.map((l) => (
              <button key={l} type="button" className={cx("chip", tab === l && "on")} aria-pressed={tab === l} onClick={() => setTab(l)}>
                {LANG_NAME[l]}
                {started(l) ? " ✓" : ""}
              </button>
            ))}
          </div>
          <div className="sm mut">Write the article in one language or in several. A reader gets the language of their screen, or the first one written.</div>
        </div>
        <div className="fld w">
          <label htmlFor="na-title">Title</label>
          <input className="in" id="na-title" maxLength={ARTICLE_RULES.title} value={t.title} onChange={(e) => set("title", e.target.value)} />
        </div>
        <div className="fld w">
          <label htmlFor="na-lead">Lead</label>
          <textarea className="in" id="na-lead" rows={2} maxLength={ARTICLE_RULES.lead} value={t.lead} onChange={(e) => set("lead", e.target.value)} />
          <div className="sm mut">One or two sentences shown in the feed and under the title.</div>
        </div>
        <div className="fld w">
          <label htmlFor="na-body">Text</label>
          <textarea className="in" id="na-body" rows={14} maxLength={ARTICLE_RULES.body} value={t.body} onChange={(e) => set("body", e.target.value)} />
          <div className="sm mut">An empty line starts a new paragraph. A line that starts with ## becomes a subheading.</div>
        </div>
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}
