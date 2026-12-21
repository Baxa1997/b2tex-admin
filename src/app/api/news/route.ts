/**
 * GET  /api/news: for a manufacturer or a buyer the published articles, the newest first, with
 *      their own marks; for B2Tex staff every article. A list holds no article text, only the
 *      title, the lead and the reading time of each language.
 * POST /api/news (B2Tex staff): writes a new article, as a draft.
 *   category   texlaw | education | fashion
 *   author     the name shown under the title (the writer's own name when empty)
 *   texts      { en?, ru?, uz? }, each { title, lead, body }
 * Both answer { articles }; POST also { code } of the new one.
 */
import { route } from "@/server/api";
import { addArticle, listNews } from "@/server/news";

export const GET = route(["maker", "buyer", "admin"], async ({ me }) => ({ articles: await listNews(me) }));

export const POST = route(["admin"], async ({ me, body }) => {
  const code = await addArticle(me, body);
  return { code, articles: await listNews(me) };
});
