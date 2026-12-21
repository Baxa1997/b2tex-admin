/** POST /api/auth/logout: removes the session cookie. */
import { json, sameOrigin } from "@/server/http";
import { deleteSession } from "@/server/session";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false, error: "forbidden" }, 403);
  await deleteSession();
  return json({ ok: true });
}
