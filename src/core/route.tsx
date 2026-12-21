"use client";
/**
 * Current route (role / view / rest) for modules, plus link helpers.
 *   href("buyer", "tenders", "TN-1187") -> "/buyer/tenders/TN-1187"
 *   const { role, view, rest, link, go } = useRoute();
 *   link("tenders", id)  // same role
 */
import { createContext, useContext, useMemo } from "react";
import { useRouter } from "next/navigation";
import type { Role } from "@/data/types";
import { sl } from "@/lib/format";

export const href = (role: Role, view: string, ...rest: (string | number)[]) =>
  "/" + [role, view, ...rest.map((r) => encodeURIComponent(String(r)))].join("/");

/** True when a URL segment refers to the given id (case/format-insensitive). */
export const sameId = (segment: string | undefined, id: string) => !!segment && sl(decodeURIComponent(segment)) === sl(id);

export interface RouteInfo {
  role: Role;
  view: string;
  /** URL segments after the view, decoded. */
  rest: string[];
}

const RouteCtx = createContext<RouteInfo | null>(null);
export const RouteProvider = RouteCtx.Provider;

export function useRoute() {
  const r = useContext(RouteCtx);
  const router = useRouter();
  if (!r) throw new Error("useRoute must be used inside a portal view");
  return useMemo(
    () => ({
      ...r,
      /** Link within the current panel. */
      link: (view: string, ...rest: (string | number)[]) => href(r.role, view, ...rest),
      /** Navigate within the current panel. */
      go: (view: string, ...rest: (string | number)[]) => router.push(href(r.role, view, ...rest)),
      push: (url: string) => router.push(url),
    }),
    [r, router]
  );
}
