/**
 * News: the articles B2Tex staff write (Admin → News) and manufacturers and
 * buyers read (News).
 *
 * ucode table `article`: one row per article with its text in up to three
 * languages. Readers get the published ones only: a draft or an archived
 * article does not exist for them. Opening an article counts its reader once
 * (a `user_mark` row per reader, see marks.ts); the totals are kept on the
 * article, and whatever changes them runs one at a time per article.
 */
import "server-only";
import { CONTENT_LANGS, minutesOf, type ContentLang, type Texts } from "@/data/content";
import { ARTICLE_CATEGORIES, ARTICLE_RULES, ARTICLE_STATUSES, completeness, type Article, type ArticleCard, type ArticleStatus, type ArticleText } from "@/data/news";
import type { Me } from "@/data/types";
import { fail, notFound, oneOf, text } from "./api";
import { dropMarksOn, marksOf, setMark, type MarkKind } from "./marks";
import { iso } from "./orgs";
import { inOrder } from "./queue";
import { ucode } from "./ucode";

type TextColumn = `${"title" | "lead" | "body"}_${ContentLang}`;
type Row = {
  guid: string;
  code?: string | null;
  category?: string | null;
  author?: string | null;
  status?: string | null;
  published_at?: string | null;
  views?: number | null;
  likes?: number | null;
  added_by_name?: string | null;
  changed_by_name?: string | null;
  created_at?: string | null;
} & Partial<Record<TextColumn, string | null>>;

const TABLE = "article";
const CODE = /^NW-\d{1,9}$/;

const actor = (me: Me) => me.user.name || me.user.email;
const statusOf = (r: Row): ArticleStatus => ARTICLE_STATUSES.find((s) => s === r.status) ?? "draft";
const count = (v: number | null | undefined) => (typeof v === "number" && v > 0 ? Math.floor(v) : 0);

/** The versions a row holds: every language with any text in it. */
function textsOf(r: Row): Texts<ArticleText> {
  const out: Texts<ArticleText> = {};
  for (const lang of CONTENT_LANGS) {
    const t = { title: r[`title_${lang}`] ?? "", lead: r[`lead_${lang}`] ?? "", body: r[`body_${lang}`] ?? "" };
    if (t.title || t.lead || t.body) out[lang] = t;
  }
  return out;
}

type Marks = Record<MarkKind, Set<string>> | null;

function base(r: Row, marks: Marks, forStaff: boolean) {
  const code = r.code ?? "";
  return {
    code,
    category: ARTICLE_CATEGORIES.find((c) => c === r.category) ?? ARTICLE_CATEGORIES[0],
    author: r.author ?? "",
    status: statusOf(r),
    // A draft keeps the day it was published before, if it was; the screens do not show it.
    publishedAt: statusOf(r) === "draft" ? "" : iso(r.published_at),
    views: count(r.views),
    likes: count(r.likes),
    liked: Boolean(marks?.article_liked.has(code)),
    saved: Boolean(marks?.article_saved.has(code)),
    ...(forStaff ? { createdAt: iso(r.created_at), addedBy: r.added_by_name ?? "", changedBy: r.changed_by_name ?? "" } : {}),
  };
}

function toCard(r: Row, marks: Marks, forStaff: boolean): ArticleCard {
  const texts = Object.fromEntries(Object.entries(textsOf(r)).map(([lang, t]) => [lang, { title: t.title, lead: t.lead, minutes: minutesOf(t.body) }]));
  return { ...base(r, marks, forStaff), texts };
}

function toArticle(r: Row, marks: Marks, forStaff: boolean): Article {
  const texts = Object.fromEntries(Object.entries(textsOf(r)).map(([lang, t]) => [lang, { ...t, minutes: minutesOf(t.body) }]));
  return { ...base(r, marks, forStaff), texts };
}

const staffOnly = (me: Me) => {
  if (me.role !== "admin") throw fail("forbidden", 403);
};

/* ---------- reading ---------- */

/**
 * For readers the published articles, the newest first, with their own marks.
 * For B2Tex staff every article: drafts first, then by when it was published.
 */
export async function listNews(me: Me): Promise<ArticleCard[]> {
  if (me.role === "admin") {
    const rows = await ucode.listAll<Row>(TABLE);
    const order = (r: Row) => (statusOf(r) === "draft" ? "1" : "0") + (r.published_at ?? r.created_at ?? "");
    return rows.sort((a, b) => order(b).localeCompare(order(a))).map((r) => toCard(r, null, true));
  }
  const [rows, marks] = await Promise.all([ucode.listAll<Row>(TABLE, { status: ["published"] }), marksOf(me.user.id)]);
  return rows.sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? "")).map((r) => toCard(r, marks, false));
}

/** An article this user may open. Anything else does not exist for them. */
async function findRow(me: Me, code: string): Promise<Row> {
  if (!CODE.test(code)) throw notFound();
  const row = (await ucode.list<Row>(TABLE, { code: [code] }, 1))[0];
  if (!row || (me.role !== "admin" && statusOf(row) !== "published")) throw notFound();
  return row;
}

/** One change of the totals at a time per article, on the row as it is then. */
const oneAtATime = <T>(row: Row, work: (fresh: Row) => Promise<T>) =>
  inOrder(`article:${row.guid}`, async () => {
    const fresh = (await ucode.list<Row>(TABLE, { guid: [row.guid] }, 1))[0];
    if (!fresh) throw notFound();
    return work(fresh);
  });

/** Adds to a total of the article and answers the row as it is after. */
const bump = (row: Row, column: "views" | "likes", by: number) =>
  oneAtATime(row, async (fresh) => {
    const value = Math.max(0, count(fresh[column]) + by);
    await ucode.update(TABLE, fresh.guid, { [column]: value });
    return { ...fresh, [column]: value };
  });

/** The article with its text. A reader who opens it for the first time is counted. */
export async function openArticle(me: Me, code: string): Promise<Article> {
  let row = await findRow(me, code);
  if (me.role === "admin") return toArticle(row, null, true);
  if (await setMark(me.user.id, "article_read", code, true)) row = await bump(row, "views", 1);
  return toArticle(row, await marksOf(me.user.id), false);
}

/* ---------- the reader's marks ---------- */

/** A reader likes an article or takes the like back, keeps it for later or drops it. */
export async function markArticle(me: Me, code: string, action: "like" | "bookmark", on: boolean): Promise<Article> {
  if (me.role === "admin") throw fail("forbidden", 403);
  let row = await findRow(me, code);
  if (action === "like") {
    if (await setMark(me.user.id, "article_liked", code, on)) row = await bump(row, "likes", on ? 1 : -1);
  } else await setMark(me.user.id, "article_saved", code, on);
  return toArticle(row, await marksOf(me.user.id), false);
}

/* ---------- the editor's side ---------- */

/** The article's details from the form, checked: the columns to write. */
function details(me: Me, input: Record<string, unknown>) {
  const category = oneOf(input.category, ARTICLE_CATEGORIES);
  if (!category) throw fail("category_required");
  const given = input.texts && typeof input.texts === "object" && !Array.isArray(input.texts) ? (input.texts as Record<string, unknown>) : {};
  const columns: Partial<Record<TextColumn, string>> = {};
  const texts: Texts<ArticleText> = {};
  for (const lang of CONTENT_LANGS) {
    const v = given[lang] && typeof given[lang] === "object" ? (given[lang] as Record<string, unknown>) : {};
    // Line ends as the browser sends them; the screens split on "\n".
    const t = { title: text(v.title, ARTICLE_RULES.title), lead: text(v.lead, ARTICLE_RULES.lead), body: text(typeof v.body === "string" ? v.body.replace(/\r\n?/g, "\n") : "", ARTICLE_RULES.body) };
    columns[`title_${lang}`] = t.title;
    columns[`lead_${lang}`] = t.lead;
    columns[`body_${lang}`] = t.body;
    if (t.title || t.lead || t.body) texts[lang] = t;
  }
  if (!Object.values(texts).some((t) => t.title)) throw fail("title_required");
  return { columns: { category, author: text(input.author, ARTICLE_RULES.author) || actor(me), ...columns }, texts };
}

/** Refuses an article readers could not read whole: a language that is started must be finished. */
function mustBeReadable(texts: Texts<ArticleText>) {
  const { complete, partial } = completeness(texts);
  if (!complete.length || partial.length) throw fail("article_incomplete", 400, { languages: partial });
}

/** Staff write a new article. It starts as a draft. */
export async function addArticle(me: Me, input: Record<string, unknown>): Promise<string> {
  staffOnly(me);
  const { columns } = details(me, input);
  const created = await ucode.create<Row>(TABLE, { ...columns, status: "draft", views: 0, likes: 0, added_by_name: actor(me), changed_by_name: actor(me) });
  // The created row comes back without its code; read it again.
  return (await ucode.list<Row>(TABLE, { guid: [created.guid] }, 1))[0]?.code ?? "";
}

/** Staff change an article. A published one must stay readable. */
export async function changeArticle(me: Me, code: string, input: Record<string, unknown>): Promise<void> {
  staffOnly(me);
  const found = await findRow(me, code);
  const { columns, texts } = details(me, input);
  await oneAtATime(found, async (row) => {
    if (statusOf(row) === "published") mustBeReadable(texts);
    await ucode.update(TABLE, row.guid, { ...columns, changed_by_name: actor(me) });
  });
}

/**
 * Staff move an article between its states.
 *   publish    a draft or an archived article goes to the readers
 *   unpublish  a published one becomes a draft again
 *   archive    it is kept for staff and hidden from readers
 */
export async function setArticleStatus(me: Me, code: string, action: "publish" | "unpublish" | "archive"): Promise<void> {
  staffOnly(me);
  await oneAtATime(await findRow(me, code), async (row) => {
    const status = statusOf(row);
    if (action === "publish") {
      if (status === "published") return;
      mustBeReadable(textsOf(row));
      // An article that comes back from the archive keeps the day it was first published.
      await ucode.update(TABLE, row.guid, { status: "published", published_at: status === "archived" && row.published_at ? row.published_at : new Date().toISOString(), changed_by_name: actor(me) });
    } else if (action === "unpublish") {
      if (status !== "published") throw fail("not_published", 409);
      await ucode.update(TABLE, row.guid, { status: "draft", changed_by_name: actor(me) });
    } else if (status !== "archived") await ucode.update(TABLE, row.guid, { status: "archived", changed_by_name: actor(me) });
  });
}

/** Staff delete an article, with every reader's marks on it. */
export async function removeArticle(me: Me, code: string): Promise<void> {
  staffOnly(me);
  await oneAtATime(await findRow(me, code), async (row) => {
    await ucode.remove(TABLE, row.guid);
    await dropMarksOn(code);
  });
}
