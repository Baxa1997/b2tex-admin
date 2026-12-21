/**
 * Keeps signed-out visitors out of the panels and sends each signed-in user to
 * their own panel. It only reads the session cookie (no ucode call), so it is a
 * first check: every API route that returns data must check the session itself.
 */
import { NextResponse, type NextRequest } from "next/server";
import { isRole } from "@/data/types";
import { SESSION_COOKIE, decodeSession } from "@/server/session";

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const panel = pathname.split("/")[1] ?? "";
  const session = await decodeSession(req.cookies.get(SESSION_COOKIE)?.value);

  if (isRole(panel)) {
    if (!session) {
      const url = new URL("/login", req.url);
      url.searchParams.set("next", pathname + search);
      return NextResponse.redirect(url);
    }
    // A manufacturer cannot open the buyer or admin panel, and so on.
    if (session.role !== panel) return NextResponse.redirect(new URL(`/${session.role}`, req.url));
    return NextResponse.next();
  }

  if (pathname === "/login" && session) return NextResponse.redirect(new URL(`/${session.role}`, req.url));
  return NextResponse.next();
}

export const config = {
  // Skip API routes, Next internals and files with an extension (images, icons).
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
