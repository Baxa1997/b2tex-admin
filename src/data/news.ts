/**
 * News: the articles B2Tex staff write (Admin → News) and manufacturers and
 * buyers read (News). Shared by the screens and the server.
 *
 * An article is written in up to three languages. It is a draft until staff
 * publish it; an archived one is kept for staff and hidden from readers.
 */
import type { ContentLang, Texts } from "./content";
import type { Tone } from "./types";

export const ARTICLE_CATEGORIES = ["texlaw", "education", "fashion"] as const;
export type ArticleCategory = (typeof ARTICLE_CATEGORIES)[number];
export const CATEGORY_NAME: Record<ArticleCategory, string> = { texlaw: "TexLaw", education: "Education", fashion: "Fashion" };

export const ARTICLE_STATUSES = ["draft", "published", "archived"] as const;
export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];
export const ARTICLE_STATUS: Record<ArticleStatus, [string, Tone]> = { draft: ["Draft", "nt"], published: ["Published", "ok"], archived: ["Archived", "nt"] };

/** Longest texts the server keeps. */
export const ARTICLE_RULES = { title: 160, lead: 400, body: 20_000, author: 80 };

/** One language's version of an article. */
export interface ArticleText {
  title: string;
  lead: string;
  /** Plain text, see blocksOf() in ./content. */
  body: string;
}

/** What a list shows of one version: no body, and how long it takes to read. */
export interface ArticleSummary {
  title: string;
  lead: string;
  minutes: number;
}

interface ArticleBase {
  code: string;
  category: ArticleCategory;
  author: string;
  status: ArticleStatus;
  /** When it was published; "" for a draft. */
  publishedAt: string;
  /** Readers who opened it (each counted once) and readers who liked it. */
  views: number;
  likes: number;
  /** The reader's own marks (always false for staff). */
  liked: boolean;
  saved: boolean;
  /** Staff only. */
  createdAt?: string;
  addedBy?: string;
  changedBy?: string;
}

/** An article in a list. */
export interface ArticleCard extends ArticleBase {
  texts: Texts<ArticleSummary>;
}

/** An article opened: with its text. */
export interface Article extends ArticleBase {
  texts: Texts<ArticleText & { minutes: number }>;
}

export interface NewsList {
  articles: ArticleCard[];
}

export interface ArticleAnswer {
  article: Article;
}

/** The languages a version is complete in (title, lead and text), and the ones only started. */
export function completeness(texts: Texts<ArticleText>): { complete: ContentLang[]; partial: ContentLang[] } {
  const complete: ContentLang[] = [];
  const partial: ContentLang[] = [];
  for (const [lang, t] of Object.entries(texts) as [ContentLang, ArticleText][]) {
    const filled = [t.title, t.lead, t.body].filter((v) => v.trim()).length;
    if (filled === 3) complete.push(lang);
    else if (filled) partial.push(lang);
  }
  return { complete, partial };
}
