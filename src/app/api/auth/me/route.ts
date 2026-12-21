/**
 * GET /api/auth/me: the signed-in user and their organisation, and for a buyer the factories
 * whose passports the company has opened.
 * 401 when there is no valid session, or the account is gone or blocked.
 */
import { getMe } from "@/server/auth";
import { unlockedCodes } from "@/server/factories";
import { json } from "@/server/http";
import { deleteSession, readSession } from "@/server/session";

export async function GET() {
  const session = await readSession();
  if (!session) return json({ ok: false, error: "signed_out" }, 401);
  try {
    const me = await getMe(session);
    if (!me) {
      await deleteSession();
      return json({ ok: false, error: "signed_out" }, 401);
    }
    return json({ ok: true, me: me.role === "buyer" ? { ...me, unlocked: await unlockedCodes(me) } : me });
  } catch (e) {
    // ucode unreachable: keep the session, the page can retry.
    console.error("[auth] profile could not be loaded:", e instanceof Error ? e.message : e);
    return json({ ok: false, error: "unavailable" }, 503);
  }
}
