import type { ReactNode } from "react";

/** Row of four KPI tiles above a content list (the prototype's `card kpi` grid on StockPlace, Gold Base, Tokens). */
export function StatTiles({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <div className="g g4" style={{ marginBottom: 16 }}>
      {items.map((k, i) => (
        <div key={i} className="card kpi">
          <span className="sm mut">{k[0]}</span>
          <b className="num">{k[1]}</b>
        </div>
      ))}
    </div>
  );
}
