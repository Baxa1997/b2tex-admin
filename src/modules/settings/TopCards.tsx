"use client";
/** Cards above some settings tables: the token totals (tokrules top). */
import { useApi } from "@/core/api";
import type { AdminTokens } from "@/data/tokens";
import { fmt } from "@/lib/format";

/** Settings → Extra modules → Tokens: credit / debit totals of the real ledger (GET /api/admin/tokens). */
export function TokenStats() {
  const { data } = useApi<AdminTokens>("/api/admin/tokens");
  const cr = data?.wallets.reduce((a, w) => a + w.credited, 0) ?? 0;
  const db = data?.wallets.reduce((a, w) => a + w.debited, 0) ?? 0;
  const kpis: [string, string][] = [
    ["Credit (earned)", fmt(cr)],
    ["Debit (spent)", fmt(db)],
    ["Balance in circulation", fmt(cr - db)],
    ["Token price", "$0.10"],
  ];
  return (
    <div className="g g4" style={{ marginBottom: 14 }}>
      {kpis.map((k) => (
        <div key={k[0]} className="card kpi">
          <span className="sm mut">{k[0]}</span>
          <b className="num">{k[1]}</b>
        </div>
      ))}
    </div>
  );
}
