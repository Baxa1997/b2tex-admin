"use client";
/**
 * Production tracking start screens:
 *  - a factory and a buyer: figures and their orders as cards
 *  - B2Tex staff: figures, the orders that need them (an open discrepancy, a
 *    stage behind its plan) and every order as a table or a board.
 *
 * Data: /api/orders (ucode tables `trade_order`, `order_lot`, `order_report`).
 * An order starts when a buyer chooses a winner in a tender.
 */
import { useMemo } from "react";
import Link from "next/link";
import { ORDER_STATUS, ORDER_STATUSES, STAGES, STAGE_COUNT, lateDays, stageName, type Lot, type Order, type OrderList } from "@/data/orders";
import { useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { fd } from "@/lib/format";
import { Kpi, ListView, LoadError, Loading, Page, Pill, type ListConfig } from "@/ui";
import { Cover, Ring, hueOf, lotHref, money, orderHref, pcs } from "./visuals";

/** The earliest stage any lot of the order is still at. */
const orderStage = (o: Order) => {
  const open = o.lots.filter((l) => l.stage < STAGE_COUNT);
  return stageName(open.length ? Math.min(...open.map((l) => l.stage)) : STAGE_COUNT);
};

function Kpis({ orders }: { orders: Order[] }) {
  const running = orders.filter((o) => o.status !== "cancelled");
  const lots = running.flatMap((o) => o.lots);
  return (
    <div className="g g4">
      <Kpi label="Orders" value={running.length} delta={`${running.filter((o) => o.status === "production").length} in production`} />
      <Kpi label="Lots" value={lots.length} delta={`${lots.filter((l) => l.stage < STAGE_COUNT).length} active`} />
      <Kpi label="Total quantity" value={pcs(lots.reduce((a, l) => a + l.quantity, 0))} delta="All lots" />
      <Kpi label="Order value" value={money(running.reduce((a, o) => a + o.value, 0))} delta="Orders that are not cancelled" />
    </div>
  );
}

export function TrackList() {
  const { role } = useRoute();
  const { data, error, reload } = useApi<OrderList>("/api/orders");
  const body = data ? role === "admin" ? <AdminOrders orders={data.orders} /> : <OrderCards orders={data.orders} /> : error ? <LoadError error={error} reload={reload} /> : <Loading />;
  if (role === "admin")
    return (
      <Page live title="Production track" sub="Every order on the platform. An order starts when a buyer chooses a winner in a tender; the factory reports on each stage and the buyer approves.">
        {body}
      </Page>
    );
  const buyer = role === "buyer";
  return (
    <Page
      live
      title={buyer ? "Order tracking" : "Production track"}
      sub={
        buyer
          ? "Your orders and their lots. Each lot passes 11 stages; you read a stage’s report once the factory has confirmed it, then approve it or say what does not match."
          : "Your buyers’ orders. Fill in the report of each stage and close the stage; the buyer reads the report from then on."
      }
    >
      {body}
    </Page>
  );
}

function OrderCards({ orders }: { orders: Order[] }) {
  const { role, link } = useRoute();
  const buyer = role === "buyer";
  if (!orders.length) return <div className="card empty">{buyer ? "No orders yet. An order starts when you choose a winner in one of your tenders." : "No orders yet. An order starts when a buyer chooses your proposal in a tender."}</div>;
  return (
    <>
      <Kpis orders={orders} />
      <div className="g" style={{ marginTop: 16 }}>
        {orders.map((o) => {
          const st = ORDER_STATUS[o.status];
          return (
            <Link key={o.code} className="card colc" href={orderHref(link, role, o)}>
              <span className="colimg" style={{ ["--h" as string]: String(hueOf(o)) }}>
                <Cover hue={hueOf(o)} />
              </span>
              <div className="tx">
                <div className="eb" data-noi18n>
                  {o.code}
                </div>
                <h3 data-noi18n>{o.title}</h3>
                <div className="sm">
                  {buyer ? "Factory: " : "Buyer: "}
                  <b data-noi18n>{buyer ? o.factory.name : o.buyer.name}</b>
                </div>
                {o.waiting ? (
                  <div style={{ marginTop: 6 }}>
                    <Pill tone="wa">{o.waiting === 1 ? "1 waiting for you" : `${o.waiting} waiting for you`}</Pill>
                  </div>
                ) : null}
              </div>
              <div className="colm">
                <div>
                  <span>Lots</span>
                  <b>{o.lots.length}</b>
                </div>
                <div>
                  <span>Quantity</span>
                  <b>{pcs(o.quantity)}</b>
                </div>
                <div>
                  <span>Status</span>
                  <Pill tone={st[1]}>{st[0]}</Pill>
                </div>
              </div>
              <Ring p={o.progress} size={58} />
            </Link>
          );
        })}
      </div>
    </>
  );
}

function AdminOrders({ orders }: { orders: Order[] }) {
  const config = useMemo<ListConfig<Order>>(
    () => ({
      key: "aorders",
      items: orders,
      modes: ["table", "board"],
      dateLabel: "Plan end",
      id: (x) => x.code,
      date: (x) => x.planEnd || undefined,
      start: (x) => x.createdAt.slice(0, 10),
      title: (x) => <bdi data-noi18n>{x.title}</bdi>,
      titleText: (x) => x.title,
      titleTyped: true,
      sub: (x) => <bdi data-noi18n>{`${x.buyer.name} → ${x.factory.name}`}</bdi>,
      status: (x) => <Pill tone={ORDER_STATUS[x.status][1]}>{ORDER_STATUS[x.status][0]}</Pill>,
      tone: (x) => ORDER_STATUS[x.status][1],
      group: (x) => ORDER_STATUS[x.status][0],
      groups: ORDER_STATUSES.map((s) => ORDER_STATUS[s][0]),
      empty: "No orders yet. An order starts when a buyer chooses a winner in a tender.",
      cardKv: (x) => [
        ["Lots", x.lots.length],
        ["Progress", `${x.progress}%`],
        ["Order value", money(x.value)],
      ],
      cols: [
        {
          label: "Order no.",
          typed: true,
          text: (x) => `${x.code} ${x.title}`,
          render: (x) => (
            <>
              <b data-noi18n>{x.code}</b>
              <div className="sm mut" data-noi18n>
                {x.title}
              </div>
            </>
          ),
        },
        {
          label: "Buyer",
          typed: true,
          text: (x) => x.buyer.name,
          render: (x) => (
            <>
              <b data-noi18n>{x.buyer.name}</b>
              <div className="sm mut" data-noi18n>
                {x.buyer.country}
              </div>
            </>
          ),
        },
        {
          label: "Factory",
          typed: true,
          text: (x) => x.factory.name,
          render: (x) => (
            <>
              <b data-noi18n>{x.factory.name}</b>
              <div className="sm mut" data-noi18n>
                {x.factory.city}
              </div>
            </>
          ),
        },
        { label: "Lots", render: (x) => x.lots.length, className: "r num" },
        { label: "Quantity", render: (x) => pcs(x.quantity), className: "r num" },
        { label: "Order value", render: (x) => money(x.value), className: "r num" },
        { label: "Current stage", render: (x) => (x.status === "cancelled" ? "—" : orderStage(x)) },
        {
          label: "Progress",
          text: (x) => `${x.progress}%`,
          render: (x) => (
            <>
              <div className="pbar" style={{ minWidth: 70 }}>
                <i style={{ width: `${x.progress}%` }}></i>
              </div>
              <small className="num">{`${x.progress}%`}</small>
            </>
          ),
        },
        { label: "Plan end", render: (x) => fd(x.planEnd), className: "num" },
        { label: "Buyer’s rating", render: (x) => (x.rating ? `${x.rating.stars} / 5` : "—"), className: "num" },
        { label: "Status", render: (x) => <Pill tone={ORDER_STATUS[x.status][1]}>{ORDER_STATUS[x.status][0]}</Pill>, text: (x) => ORDER_STATUS[x.status][0] },
      ],
    }),
    [orders]
  );
  return (
    <>
      <div style={{ marginBottom: 16 }}>
        <Kpis orders={orders} />
      </div>
      <Problems orders={orders} />
      <ListView config={config} />
    </>
  );
}

/* ---------- what needs B2Tex ---------- */

type Problem = { o: Order; l: Lot; stage: number; kind: "new" | "open" | "late"; days: number };

/** Open discrepancies (those nobody at B2Tex has written on first), then the lots behind their plan, the latest first. */
function problemsOf(orders: Order[]): Problem[] {
  const out: Problem[] = [];
  for (const o of orders) {
    if (o.status === "cancelled") continue;
    for (const l of o.lots) {
      for (const stage of l.disputed) out.push({ o, l, stage, kind: l.unheard.includes(stage) ? "new" : "open", days: 0 });
      const days = lateDays(l);
      if (days) out.push({ o, l, stage: l.stage, kind: "late", days });
    }
  }
  const rank = { new: 0, open: 1, late: 2 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || b.days - a.days);
}

/** The orders B2Tex should step into: what the buyer says does not match, and deadlines that have passed. */
function Problems({ orders }: { orders: Order[] }) {
  const { role, link } = useRoute();
  const problems = useMemo(() => problemsOf(orders), [orders]);
  if (!problems.length) return null;
  return (
    <div className="card p0" style={{ marginBottom: 16 }}>
      <div className="ch" style={{ padding: "14px 16px 0" }}>
        <h3>Needs B2Tex</h3>
      </div>
      <div className="scroll">
        <table className="stack">
          <thead>
            <tr>
              <th>Problem</th>
              <th>Order no.</th>
              <th>Lot and stage</th>
              <th>Buyer</th>
              <th>Factory</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {problems.slice(0, 30).map((p) => (
              <tr key={`${p.l.code}|${p.stage}|${p.kind}`}>
                <td data-l="Problem">
                  {p.kind === "late" ? <Pill tone="wa">{p.days === 1 ? "1 day late" : `${p.days} days late`}</Pill> : p.kind === "new" ? <Pill tone="no">New discrepancy</Pill> : <Pill tone="nt">Discrepancy · you have written</Pill>}
                </td>
                <td data-l="Order no.">
                  <b data-noi18n>{p.o.code}</b>
                  <div className="sm mut" data-noi18n>
                    {p.o.title}
                  </div>
                </td>
                <td data-l="Lot and stage">
                  <bdi data-noi18n>{p.l.code}</bdi>
                  {" · "}
                  {STAGES[p.stage]}
                </td>
                <td data-l="Buyer" data-noi18n>
                  {p.o.buyer.name}
                </td>
                <td data-l="Factory" data-noi18n>
                  {p.o.factory.name}
                </td>
                <td className="r">
                  <Link className="btn s" href={lotHref(link, role, p.o, p.l, p.stage)}>
                    Open lot
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
