"use client";
/** Pieces the reader's News and Admin → News share. */
import { Fragment } from "react";
import { CONTENT_LANGS, LANG_TAG, blocksOf, pickLang, type ContentLang, type Texts } from "@/data/content";
import { ARTICLE_STATUS, type ArticleCard } from "@/data/news";
import { useLang } from "@/i18n/lang";
import { Pill } from "@/ui";

/** The language of the screen, which decides the version of a text a reader gets. */
export const useScreenLang = () => useLang((s) => s.lang);

/** The version to show of a text written in several languages, and which language it is in. */
export function versionOf<T>(texts: Texts<T>, lang: string): { lang: ContentLang; text: T } | null {
  const l = pickLang(texts, lang);
  const text = l ? texts[l] : undefined;
  return l && text ? { lang: l, text } : null;
}

/** The title of an article in the language of the screen, or the first it has. */
export const titleOf = (x: ArticleCard, lang: string) => versionOf(x.texts, lang)?.text.title || x.code;

/** Marks a text that is shown in another language than the screen's. */
export const LangTag = ({ of, screen }: { of: ContentLang; screen: string }) =>
  of === screen ? null : (
    <span className="pill" data-noi18n title={of}>
      {LANG_TAG[of]}
    </span>
  );

/** "EN · RU": the languages a text is written in. */
export const languagesOf = (texts: Texts<unknown>) =>
  CONTENT_LANGS.filter((l) => texts[l])
    .map((l) => LANG_TAG[l])
    .join(" · ");

export const StatusPill = ({ x }: { x: Pick<ArticleCard, "status"> }) => <Pill tone={ARTICLE_STATUS[x.status][1]}>{ARTICLE_STATUS[x.status][0]}</Pill>;

/** An article's text: paragraphs and subheadings, as written. Renders the blocks themselves, with no wrapper. */
export function ArticleBody({ body }: { body: string }) {
  return (
    <>
      {blocksOf(body).map((b, i) => (
        <Fragment key={i}>
          {b.kind === "heading" ? (
            <h2 data-noi18n>{b.text}</h2>
          ) : (
            <p data-noi18n style={{ whiteSpace: "pre-line" }}>
              {b.text}
            </p>
          )}
        </Fragment>
      ))}
    </>
  );
}
