/**
 * GET    /api/news/{code}: the article with its text. A reader gets a published one only, and is
 *        counted as its reader the first time.
 * POST   /api/news/{code} { action }
 *   B2Tex staff   save { category, author, texts } | publish | unpublish | archive
 *   a reader      like { on } | bookmark { on }
 * DELETE /api/news/{code} (B2Tex staff): deletes it with every reader's marks.
 * GET and POST answer { article }; DELETE answers { articles }.
 */
import { fail, oneOf, route } from "@/server/api";
import { changeArticle, listNews, markArticle, openArticle, removeArticle, setArticleStatus } from "@/server/news";

type Params = { code: string };
const READERS = ["maker", "buyer", "admin"] as const;

export const GET = route<Params>([...READERS], async ({ me, params }) => ({ article: await openArticle(me, params.code) }));

export const POST = route<Params>([...READERS], async ({ me, params, body }) => {
  if (me.role === "admin") {
    const action = oneOf(body.action, ["save", "publish", "unpublish", "archive"] as const);
    if (!action) throw fail("invalid_action");
    if (action === "save") await changeArticle(me, params.code, body);
    else await setArticleStatus(me, params.code, action);
    return { article: await openArticle(me, params.code) };
  }
  const action = oneOf(body.action, ["like", "bookmark"] as const);
  if (!action) throw fail("invalid_action");
  return { article: await markArticle(me, params.code, action, body.on === true) };
});

export const DELETE = route<Params>(["admin"], async ({ me, params }) => {
  await removeArticle(me, params.code);
  return { articles: await listNews(me) };
});
