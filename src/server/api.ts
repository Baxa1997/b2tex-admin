/**
 * Wrapper for the API route handlers that need a signed-in user.
 *
 *   export const POST = route<{ id: string }>(["admin"], async ({ me, params, body }) => {
 *     ...
 *     return { request };          // answered as { ok: true, request }
 *   });
 *
 * It refuses requests sent from other sites, checks the session cookie and the
 * panel, and re-reads the user from ucode, so a removed or blocked account
 * loses access at once. Throw `fail(...)` to answer with an error code.
 */
import "server-only";
import type { Me, Role } from "@/data/types";
import { getMe } from "./auth";
import { json, sameOrigin } from "./http";
import { deleteSession, readSession, type Session } from "./session";
import { UcodeError } from "./ucode";

/** An error the route answers with: an HTTP status and a short code the screens turn into a message. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly info: Record<string, unknown> = {}
  ) {
    super(code);
  }
}

/** 400 with a code, e.g. fail("comment_required"). */
export const fail = (code: string, status = 400, info: Record<string, unknown> = {}) => new HttpError(status, code, info);
export const notFound = () => new HttpError(404, "not_found");

export interface Ctx<P> {
  req: Request;
  session: Session;
  /** The signed-in user, freshly read from ucode. */
  me: Me;
  params: P;
  /** The JSON body ({} for GET). */
  body: Record<string, unknown>;
}

/** Answers a thrown error; shared with the routes that have no session (invite). */
export function answerError(req: Request, e: unknown) {
  if (e instanceof HttpError) return json({ ok: false, error: e.code, ...e.info }, e.status);
  // The message never holds a password, a token or the API key.
  console.error(`[api] ${req.method} ${new URL(req.url).pathname}:`, e instanceof Error ? e.message : e);
  return json({ ok: false, error: "unavailable" }, e instanceof UcodeError ? 503 : 500);
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  // A form with files is read by the handler itself (req.formData()).
  if (req.method === "GET" || (req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) return {};
  const body: unknown = await req.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

/** The checks every signed-in route starts with. Throws an HttpError when they fail. */
async function authorise(req: Request, roles: Role[]): Promise<{ session: Session; me: Me }> {
  if (req.method !== "GET" && !sameOrigin(req)) throw new HttpError(403, "forbidden");
  const session = await readSession();
  if (!session) throw new HttpError(401, "signed_out");
  if (!roles.includes(session.role)) throw new HttpError(403, "forbidden");
  const me = await getMe(session);
  if (!me) {
    await deleteSession();
    throw new HttpError(401, "signed_out");
  }
  return { session, me };
}

export function route<P = Record<string, never>>(roles: Role[], handler: (ctx: Ctx<P>) => Promise<Record<string, unknown>>) {
  return async (req: Request, context: { params: Promise<P> }) => {
    try {
      const who = await authorise(req, roles);
      const data = await handler({ req, ...who, params: await context.params, body: await readBody(req) });
      return json({ ok: true, ...data });
    } catch (e) {
      return answerError(req, e);
    }
  };
}

/** Like `route`, for a handler that builds the whole answer itself (a file download). */
export function rawRoute<P = Record<string, never>>(roles: Role[], handler: (ctx: Omit<Ctx<P>, "body">) => Promise<Response>) {
  return async (req: Request, context: { params: Promise<P> }) => {
    try {
      const who = await authorise(req, roles);
      return await handler({ req, ...who, params: await context.params });
    } catch (e) {
      return answerError(req, e);
    }
  };
}

/* ---------- input helpers ---------- */

/** A trimmed string no longer than `max` ("" for anything that is not a string). */
export const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** `v` if it is one of `allowed`, otherwise null. */
export const oneOf = <T extends string>(v: unknown, allowed: readonly T[]): T | null => (typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : null);

/** A whole number within the limits, or null. */
export function int(v: unknown, min: number, max: number): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.trim().replace(/[\s,]/g, "")) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}
