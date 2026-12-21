"use client";
/**
 * Tab strip (the prototype's `.tabs`). Pair with useTab(key, default) from
 * core/store/ui to keep the selected tab while navigating.
 *   const [tab, setTab] = useTab("tenders", "cur");
 *   <Tabs value={tab} onChange={setTab} tabs={[{ id: "cur", label: "Current tenders" }, { id: "my", label: "My tenders", count: 3 }]} />
 */
import type { CSSProperties, ReactNode } from "react";
import { cx } from "@/lib/format";

export interface TabDef {
  id: string;
  label: ReactNode;
  count?: number | string;
}

export function Tabs({ tabs, value, onChange, className, style }: { tabs: TabDef[]; value: string; onChange: (id: string) => void; className?: string; style?: CSSProperties }) {
  return (
    <div className={cx("tabs", className)} role="tablist" style={style}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={t.id === value} className={t.id === value ? "on" : undefined} onClick={() => onChange(t.id)}>
          {t.label}
          {t.count != null ? (
            <>
              {" "}
              <span className="tc">{t.count}</span>
            </>
          ) : null}
        </button>
      ))}
    </div>
  );
}
