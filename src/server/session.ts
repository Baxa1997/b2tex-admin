/**
 * The portal's own session: a signed cookie that says who is signed in.
 * It carries ids only (no name or email); details are read from ucode when needed.
 * ucode checks the password at sign-in; after that the portal trusts this cookie.
 */
import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { isRole, type Role } from "@/data/types";

export const SESSION_COOKIE = "b2tex_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export interface Session {
  /** guid of the user's row in the ucode table `portal_user` */
  uid: string;
  /** the panel this user may open */
  role: Role;
  /** guid of the user's organisation, when they have one */
  org: string | null;
  /** When the session began, in seconds. Only on a session read from a cookie. */
  iat?: number;
}

/** The key that signs the portal's tokens (session cookies and invite links). */
export function secret() {
  const value = process.env.SESSION_SECRET ?? "";
  if (value.length < 32) throw new Error("SESSION_SECRET is missing or shorter than 32 characters (see .env.example)");
  return new TextEncoder().encode(value);
}

export function encodeSession(s: Session) {
  return new SignJWT({ role: s.role, org: s.org })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(s.uid)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(secret());
}

/** The session in a cookie value, or null when it is missing, expired or not signed by us. */
export async function decodeSession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    // Tokens signed for another purpose (invite links carry `use`) are not sessions.
    if (payload.use !== undefined) return null;
    if (typeof payload.sub !== "string" || typeof payload.role !== "string" || !isRole(payload.role)) return null;
    return { uid: payload.sub, role: payload.role, org: typeof payload.org === "string" ? payload.org : null, iat: typeof payload.iat === "number" ? payload.iat : undefined };
  } catch {
    return null;
  }
}

export async function createSession(s: Session) {
  (await cookies()).set(SESSION_COOKIE, await encodeSession(s), {
    httpOnly: true, // not readable by page scripts
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function readSession() {
  return decodeSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function deleteSession() {
  (await cookies()).delete(SESSION_COOKIE);
}
