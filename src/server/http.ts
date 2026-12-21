/** Small helpers shared by the API route handlers. */
import "server-only";

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * False when a browser sends the request from another site. Browsers attach
 * `Origin` to every POST, so a form on a foreign page cannot act for the user.
 */
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return true; // not sent by non-browser clients
  try {
    return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  } catch {
    return false;
  }
}

export const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";

const hits = new Map<string, number[]>();

/**
 * Allows `max` calls per `windowMs` for a key. Kept in memory, so it protects
 * one server process; with several instances it is only a first line of defence.
 */
export function allow(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  const ok = recent.length < max;
  if (ok) recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  return ok;
}
