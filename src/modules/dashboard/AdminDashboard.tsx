"use client";
/**
 * Admin analytics (/admin/dashboard): the companies on the platform, what
 * waits for a moderator, and the trade going through it.
 *
 * Every figure is counted on the server from the tables at the moment the
 * page is opened; nothing here is stored or estimated.
 *
 * Data: GET /api/dashboard.
 */
import Link from "next/link";
import { Kpi, LoadError, Loading, Page, Pill, SimpleTable, TierBadge, TierDot } from "@/ui";
import { useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import type { AdminSummary } from "@/data/dashboard";
import { REG, REGION_KEYS, TIER_OF_STATUS } from "@/data/reference";
import type { RegionKey } from "@/data/types";
import { fmt } from "@/lib/format";
import { Line, totalValue } from "./parts";

const pct = (a: number, b: number) => `${b ? (a / b) * 100 : 0}%`;
const regionName = (key: string) => (key in REG ? REG[key as RegionKey][0] : "");

/** "+3 new in 30 days", or the words for none. */
const lately = (n: number, some: string, none: string) => (n ? `+${n} ${some}` : none);

type TopRow = AdminSummary["requests"]["top"][number];

export default function AdminDashboard() {
  const { link } = useRoute();
  const { data: s, error, reload } = useApi<AdminSummary>("/api/dashboard");

  if (!s)
    return (
      <Page live title="Platform analytics">
        {error ? <LoadError error={error} reload={reload} /> : <Loading kind="dash" />}
      </Page>
    );

  const f = s.factories;
  const w = s.waiting;
  const waiting = w.waitlist + w.verification + w.changes + w.files + w.certificates + w.topups + w.passwords + w.stands + w.orders;
  // The regions that have factories, the largest first; factories without a region come last.
  const regions = [...REGION_KEYS.map((k) => ({ name: regionName(k), counts: s.regions[k] ?? [0, 0, 0] })), { name: "Region not set", counts: s.regions[""] ?? [0, 0, 0] }]
    .map((r) => ({ ...r, total: r.counts[0] + r.counts[1] + r.counts[2] }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total);
  const max = Math.max(1, ...regions.map((r) => r.total));

  return (
    <Page live title="Platform analytics" sub="The companies on the platform, what waits for a moderator and the trade going through it, counted now.">
      <div className="g g4">
        <Kpi label="Grey · basic" value={fmt(f.basic)} delta={lately(f.joined, "new in 30 days", "No new factories in 30 days")} tone={f.joined ? "up" : ""} />
        <Kpi label="Turquoise · verified" value={fmt(f.verified)} delta={lately(f.verifiedLately, "verified in 30 days", "None verified in 30 days")} tone={f.verifiedLately ? "up" : ""} />
        <Kpi label="Emerald · audited" value={fmt(f.audited)} delta={lately(f.auditedLately, "audited in 30 days", "None audited in 30 days")} tone={f.auditedLately ? "up" : ""} />
        <Kpi label="Buyer companies" value={fmt(s.buyers.total)} delta={lately(s.buyers.joined, "new in 30 days", "No new buyers in 30 days")} tone={s.buyers.joined ? "up" : ""} />
      </div>
      <div className="g g-73" style={{ marginTop: 16 }}>
        <div className="card">
          <div className="ch">
            <h3>Factories by region and passport</h3>
            <div className="legend" style={{ margin: 0 }}>
              <span>
                <TierDot color="var(--gr)" />
                Grey
              </span>
              <span>
                <TierDot color="var(--tq)" />
                Turquoise
              </span>
              <span>
                <TierDot color="var(--em)" />
                Emerald
              </span>
            </div>
          </div>
          {regions.length ? (
            <div className="bars">
              {regions.map((r) => (
                <div key={r.name} className="brow">
                  <span>{r.name}</span>
                  <div className="track" style={{ width: pct(r.total, max) }}>
                    <i style={{ width: pct(r.counts[0], r.total), background: "var(--gr)" }}></i>
                    <i style={{ width: pct(r.counts[1], r.total), background: "var(--tq)" }}></i>
                    <i style={{ width: pct(r.counts[2], r.total), background: "var(--em)" }}></i>
                  </div>
                  <b className="num">{r.total}</b>
                </div>
              ))}
            </div>
          ) : (
            <p className="mut">No factories yet.</p>
          )}
          {f.blocked ? <p className="sm mut" style={{ marginTop: 12 }}>{f.blocked === 1 ? "1 blocked factory is not counted." : `${f.blocked} blocked factories are not counted.`}</p> : null}
        </div>
        <div className="card">
          <div className="ch">
            <h3>Waiting for you</h3>
            <Pill tone={waiting ? "wa" : "ok"}>{waiting ? String(waiting) : "Nothing waits"}</Pill>
          </div>
          <div className="list">
            <Line icon="list" href={link("waitlist")} title="Waitlist applications" figure={w.waitlist} />
            <Line icon="shield" href={link("audit")} title="Verification and audit requests" figure={w.verification} />
            <Line icon="edit" href={w.changesAt ? link("manufacturers", w.changesAt) : link("manufacturers")} title="Passport edits to moderate" figure={w.changes} />
            <Line icon="doc" href={w.filesAt ? link("manufacturers", w.filesAt) : link("manufacturers")} title="Documents and photos to check" figure={w.files} />
            <Line icon="cert" href={link("certificates")} title="Certificates to check" figure={w.certificates} />
            <Line icon="token" href={link("tokens")} title="Token top-ups to confirm" figure={w.topups} />
            <Line icon="lock" href={link("passwords")} title="Password requests" figure={w.passwords} />
            <Line icon="event" href={link("events")} title="Stand requests to confirm" figure={w.stands} />
            <Line icon="kanban" href={link("orders")} title="Order discrepancies to settle" figure={w.orders} />
          </div>
        </div>
      </div>
      <div className="g g3" style={{ marginTop: 16 }}>
        <Kpi label="Open tenders" value={fmt(s.tenders.open)} delta={s.tenders.deciding ? `${s.tenders.deciding} waiting for the buyer’s decision` : s.tenders.open ? "All collecting proposals" : "No open tenders"} />
        <Kpi label={`Orders started in ${s.orders.year}`} value={fmt(s.orders.started)} delta={s.orders.started ? totalValue(s.orders.value) : "No orders yet"} />
        <Kpi label="Tokens added this month" value={fmt(s.tokens.issued)} delta={`Bought ${fmt(s.tokens.bought)} · Bonus ${fmt(s.tokens.bonus)} · Spent ${fmt(s.tokens.spent)}`} />
      </div>
      <div className="card p0" style={{ marginTop: 16 }}>
        <div className="ch" style={{ padding: "16px 18px 4px" }}>
          <h3>Requests through the platform</h3>
          <span className="sm mut">{s.requests.total === 1 ? "1 request in 90 days" : `${s.requests.total} requests in 90 days`}</span>
        </div>
        <SimpleTable<TopRow>
          rows={s.requests.top}
          empty="No buyer has sent a request in the last 90 days."
          cols={[
            {
              label: "Factory",
              render: (x) => (
                <Link href={link("manufacturers", x.code)} data-noi18n>
                  {x.name}
                </Link>
              ),
            },
            { label: "Region", render: (x) => regionName(x.region) || "—" },
            { label: "Passport", render: (x) => <TierBadge tier={TIER_OF_STATUS[x.makerStatus]} /> },
            { label: "Requests", className: "r num", render: (x) => x.count },
          ]}
        />
      </div>
    </Page>
  );
}
