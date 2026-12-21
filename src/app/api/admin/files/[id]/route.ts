/**
 * POST /api/admin/files/{id}: { action }
 *   approve              accepts a document or publishes a photo
 *   reject  { comment }  sends it back; the company reads the comment
 */
import { fail, oneOf, route, text } from "@/server/api";
import { moderateFile } from "@/server/files";

export const POST = route<{ id: string }>(["admin"], async ({ params, body, me }) => {
  const action = oneOf(body.action, ["approve", "reject"] as const);
  if (!action) throw fail("invalid_action");
  return { file: await moderateFile(params.id, me, action, text(body.comment, 1000)) };
});
