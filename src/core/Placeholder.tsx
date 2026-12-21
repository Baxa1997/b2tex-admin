"use client";
import { Page } from "@/ui";
import { useRoute } from "./route";
import { navLabel } from "./nav";

/** Temporary screen for a view that has not been ported yet. */
export function Placeholder({ name }: { name: string }) {
  const { role, view } = useRoute();
  return (
    <Page eyebrow={name} title={navLabel(role, view)}>
      <div className="card empty">This screen is being ported from the prototype.</div>
    </Page>
  );
}
