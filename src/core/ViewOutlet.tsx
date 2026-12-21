"use client";
/** Renders the module component for /{role}/{view}/{...rest}, with route context and access checks. */
import { useEffect, useLayoutEffect, useMemo } from "react";
import Link from "next/link";
import type { Role } from "@/data/types";
import { Page } from "@/ui";
import { RouteProvider } from "./route";
import { VIEWS } from "./registry";
import { defaultView, isLocked } from "./nav";
import { useSession } from "./store/session";
import { LockedView } from "./LockedView";
import { rise } from "@/ui/motion";

export function ViewOutlet({ role, view, rest }: { role: Role; view: string; rest: string[] }) {
  const mst = useSession((s) => s.mst);
  const setLastView = useSession((s) => s.setLastView);
  const key = rest.join("/");
  const info = useMemo(() => ({ role, view, rest: key ? key.split("/") : [] }), [role, view, key]);

  useEffect(() => {
    if (VIEWS[role]?.[view]) setLastView(role, view);
  }, [role, view, setLastView]);

  // Every page opens with a short fade and rise. A full-width page (the map)
  // only fades: moving it would shift the panels that are fixed to the window.
  useLayoutEffect(() => {
    const main = document.getElementById("main");
    if (!main) return;
    const move = !main.classList.contains("full");
    for (const el of Array.from(main.children)) rise(el, move);
  }, [role, view, key]);

  const Comp = VIEWS[role]?.[view];
  let body;
  if (!Comp)
    body = (
      <Page eyebrow="404" title="Page not found" sub="This section does not exist in this panel.">
        <Link className="btn m" href={`/${role}/${defaultView(role)}`}>
          Go to dashboard
        </Link>
      </Page>
    );
  else if (isLocked(role, view, mst)) body = <LockedView view={view} />;
  else body = <Comp key={view} />;

  return <RouteProvider value={info}>{body}</RouteProvider>;
}
