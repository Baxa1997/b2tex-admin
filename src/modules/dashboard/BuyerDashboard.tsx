"use client";
/**
 * Buyer dashboard (/buyer/dashboard).
 *
 * Everything on it is counted from the company's own tenders, requests and
 * orders, the same lists their screens show; "Upcoming" also names the next
 * exhibitions of the calendar.
 *
 * Data: GET /api/tenders, /api/requests, /api/orders, /api/exhibitions.
 */
import Link from "next/link";
import { Icon, Kpi, Loading, Page } from "@/ui";
import { messageOf, useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { useOrg } from "@/core/store/session";
import type { ExhibitionList } from "@/data/exhibitions";
import type { OrderList } from "@/data/orders";
import type { RequestList } from "@/data/requests";
import type { TenderList } from "@/data/tenders";
import { fd } from "@/lib/format";
import { deadlineText } from "@/modules/tenders/Brief";
import { OrderMini } from "@/modules/tracking/OrderMini";
import { trackView } from "@/modules/tracking/visuals";
import { ExhibitionLine, Line, nextExhibitions, totalValue } from "./parts";

export default function BuyerDashboard() {
  const { role, link, go } = useRoute();
  const o = useOrg("buyer");
  const { data: sent } = useApi<RequestList>("/api/requests");
  const news = sent?.requests.filter((r) => r.unread > 0).length ?? 0;
  const { data: own } = useApi<TenderList>("/api/tenders");
  const active = (own?.tenders ?? []).filter((t) => t.stage === "collecting" || t.stage === "review");
  const deciding = active.filter((t) => t.stage === "review" && t.proposals > 0);
  const received = active.reduce((sum, t) => sum + t.proposals, 0);
  const orders = useApi<OrderList>("/api/orders");
  const running = (orders.data?.orders ?? []).filter((x) => x.status === "contract" || x.status === "production");

  // What is ahead: the nearest proposal deadlines, the tenders that wait for a winner, and when the running orders are planned to end.
  const deadlines = active
    .filter((t) => t.stage === "collecting")
    .sort((a, b) => a.deadlineAt.localeCompare(b.deadlineAt))
    .slice(0, 2);
  const ending = running
    .filter((x) => x.planEnd)
    .sort((a, b) => a.planEnd.localeCompare(b.planEnd))
    .slice(0, 2);
  const { data: calendar } = useApi<ExhibitionList>("/api/exhibitions");
  const exhibitions = nextExhibitions(calendar?.exhibitions, 2);
  const loaded = Boolean(own && orders.data);
  const nothing = loaded && !deadlines.length && !deciding.length && !ending.length && !exhibitions.length;
  const coded = (text: string, code: string) => (
    <>
      {text}
      {" · "}
      <bdi data-noi18n>{code}</bdi>
    </>
  );

  return (
    <Page
      live
      title={`Welcome back, ${o.n}`}
      sub="Your tenders, requests and orders in one place."
      actions={
        <>
          <Link className="btn" href={link("manufacturers")}>
            Find manufacturers
          </Link>
          <button className="btn m" type="button" onClick={() => go("new-tender")}>
            <Icon name="plus" /> Create tender
          </button>
        </>
      }
    >
      <div className="g g4">
        <Kpi label="Active tenders" value={own ? String(active.length) : "—"} delta={!own ? "" : deciding.length ? `${deciding.length} waiting for your decision` : active.length ? "Collecting proposals" : "No open tenders"} tone={deciding.length ? "up" : ""} />
        <Kpi label="Proposals received" value={own ? String(received) : "—"} delta={own ? "On your open tenders" : ""} />
        <Kpi label="Requests" value={sent ? String(sent.requests.length) : "—"} delta={!sent ? "" : news ? `${news} with new messages` : "No new messages"} tone={news ? "up" : ""} />
        <Kpi
          label="Orders in work"
          value={orders.data ? String(running.length) : "—"}
          delta={orders.data ? (running.length ? totalValue(running.reduce((a, x) => a + x.value, 0)) : "No orders in work") : orders.error ? messageOf(orders.error) : ""}
        />
      </div>
      <div className="g g-73" style={{ marginTop: 16 }}>
        <OrderMini list={orders} />
        <div className="card">
          <div className="ch">
            <h3>Upcoming</h3>
          </div>
          {nothing ? (
            <p className="mut">Nothing is scheduled. The deadlines of your tenders and orders and the next exhibitions appear here.</p>
          ) : !loaded ? (
            <Loading kind="block" />
          ) : (
            <div className="list">
              {deciding.map((t) => (
                <Line key={t.code} icon="tender" href={link("tenders", t.code)} title={coded("Choose the winner", t.code)} sub={t.proposals === 1 ? "1 proposal to compare" : `${t.proposals} proposals to compare`} />
              ))}
              {deadlines.map((t) => (
                <Line key={t.code} icon="tender" href={link("tenders", t.code)} title={coded("Proposal deadline", t.code)} sub={`${deadlineText(t.deadlineAt)}, Tashkent time`} />
              ))}
              {ending.map((x) => (
                <Line key={x.code} icon="kanban" href={link(trackView(role), x.code)} title={coded("Planned end of production", x.code)} sub={fd(x.planEnd)} />
              ))}
              {exhibitions.map((x) => (
                <ExhibitionLine key={x.code} x={x} href={link("events", x.code)} />
              ))}
            </div>
          )}
        </div>
      </div>
    </Page>
  );
}
