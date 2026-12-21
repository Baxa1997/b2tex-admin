"use client";
/**
 * The list of requests, for all three panels, and the way into one request:
 *   buyer  /buyer/requests   "My requests": what the company sent
 *   maker  /maker/requests   "Buyer requests": what was sent to the factory
 *   admin  /admin/requests   every request, read-only
 *
 * Data: GET /api/requests (ucode table `buyer_request`).
 */
import { useMemo } from "react";
import { STATUS_FOR, type RequestList, type TradeRequest } from "@/data/requests";
import { useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { ListView, LoadError, Loading, Page, Pill, type ListConfig } from "@/ui";
import { day } from "@/modules/companies/real";
import { RequestPage, type RequestMode } from "./RequestPage";

const TEXT: Record<RequestMode, { title: string; sub: string; empty: string }> = {
  buyer: {
    title: "My requests",
    sub: "Direct requests to factories from the catalog, as a simple CRM. Free and without escrow; you may move to any channel you like.",
    empty: "No requests yet. Open a factory's passport and send it a request.",
  },
  maker: {
    title: "Buyer requests",
    sub: "Direct requests from the manufacturer catalog. No escrow here: you agree terms with the buyer yourselves.",
    empty: "No requests yet. Buyers write to you from your passport.",
  },
  admin: { title: "Requests", sub: "Every request a buyer has sent to a factory, with its chat. You can read them, not change them.", empty: "No requests yet." },
};

const buyerOf = (x: TradeRequest) => [x.buyer.name, x.buyer.country].filter(Boolean).join(", ");

export function RequestsScreen({ mode }: { mode: RequestMode }) {
  const { rest } = useRoute();
  const { data, error, reload } = useApi<RequestList>("/api/requests");
  const items = data?.requests;

  const config = useMemo<ListConfig<TradeRequest>>(() => {
    const labels = STATUS_FOR[mode === "buyer" ? "buyer" : "maker"];
    const status = (x: TradeRequest) => <Pill tone={labels[x.status][1]}>{labels[x.status][0]}</Pill>;
    // The other side of the request, as this panel names it.
    const who = (x: TradeRequest) => (mode === "buyer" ? x.factory.name : mode === "maker" ? buyerOf(x) : `${buyerOf(x)} → ${x.factory.name}`);
    const product = (x: TradeRequest) => (
      <>
        <bdi data-noi18n>{x.product}</bdi>
        {x.unread ? (
          <>
            {" "}
            <i className="lbd" title="Unread messages">
              {x.unread}
            </i>
          </>
        ) : null}
      </>
    );
    const party = (name: string, x: TradeRequest) => (
      <>
        <b data-noi18n>{name}</b>
        <div className="sm mut" data-noi18n>
          {x.code}
        </div>
      </>
    );
    return {
      key: mode === "buyer" ? "breqs" : mode === "maker" ? "mreqs" : "areqs",
      items: items ?? [],
      id: (x) => x.code,
      title: product,
      titleText: (x) => x.product,
      titleTyped: true,
      sub: (x) => <bdi data-noi18n>{who(x)}</bdi>,
      status,
      tone: (x) => labels[x.status][1],
      group: (x) => labels[x.status][0],
      groups: Object.values(labels).map((l) => l[0]),
      date: (x) => x.createdAt.slice(0, 10),
      dateLabel: mode === "maker" ? "Received" : "Sent",
      empty: TEXT[mode].empty,
      cardKv: (x) => [
        ["Quantity", x.quantity],
        ["Incoterms", x.incoterms || "—"],
      ],
      cols: [
        ...(mode === "admin"
          ? [
              { label: "Request", typed: true, text: (x: TradeRequest) => x.product, render: (x: TradeRequest) => party(x.product, x) },
              { label: "Buyer", typed: true, text: buyerOf, render: (x: TradeRequest) => <bdi data-noi18n>{buyerOf(x)}</bdi> },
              { label: "Factory", typed: true, text: (x: TradeRequest) => x.factory.name, render: (x: TradeRequest) => <bdi data-noi18n>{x.factory.name}</bdi> },
            ]
          : [
              { label: mode === "buyer" ? "Factory" : "Buyer", typed: true, text: who, render: (x: TradeRequest) => party(who(x), x) },
              { label: "Product", typed: true, text: (x: TradeRequest) => x.product, render: product },
            ]),
        { label: "Quantity", render: (x) => <span className="num">{x.quantity}</span>, text: (x) => x.quantity },
        { label: "Incoterms", render: (x) => x.incoterms || "—" },
        { label: mode === "maker" ? "Received" : "Sent", render: (x) => day(x.createdAt) },
        { label: "Status", render: status, text: (x) => labels[x.status][0] },
      ],
    };
  }, [items, mode]);

  if (rest[0]) return <RequestPage key={rest[0]} code={rest[0]} mode={mode} onChanged={reload} />;
  const t = TEXT[mode];
  return (
    <Page live title={t.title} sub={t.sub}>
      {items ? <ListView config={config} /> : error ? <LoadError error={error} reload={reload} /> : <Loading kind="list" />}
    </Page>
  );
}
