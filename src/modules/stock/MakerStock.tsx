"use client";
/**
 * Maker · Stock Place (/maker/stock): my stock cards and incoming purchase
 * requests paid through escrow. Ported from the prototype's V.stock with the
 * L.stock and L.mdeals list configs.
 */
import { useMemo } from "react";
import type { Role } from "@/data/types";
import { DetailPage, DocsCard, Icon, ListView, Page, Pill, PhotosCard, type ListConfig } from "@/ui";
import { sameId, useRoute } from "@/core/route";
import { navLabel } from "@/core/nav";
import { openModal, toast } from "@/core/store/ui";
import { fd, usd } from "@/lib/format";
import { ESC, STOCK_GROUPS, escTone, useStock } from "./store";
import type { EscrowDeal, StockCard } from "./types";
import { DealChat, EscrowCard, StagePill } from "./parts";
import { AddStockDialog } from "./AddStockDialog";

function cardsConfig(items: StockCard[]): ListConfig<StockCard> {
  const unpublish = (x: StockCard) => {
    useStock.getState().unpublish(x.id);
    toast("Card unpublished");
  };
  return {
    key: "stock",
    head: "My stock cards",
    dateLabel: "Published",
    items,
    title: (x) => x.n,
    sub: (x) => x.cat,
    group: (x) => x.st,
    groups: STOCK_GROUPS,
    cardKv: (x) => [
      ["In stock", x.q],
      ["Price", x.p],
    ],
    cols: [
      {
        label: "Card",
        render: (x) => (
          <>
            <b>{x.n}</b>
            <div className="sm mut">{x.id}</div>
          </>
        ),
        hideInDetail: true,
      },
      { label: "In stock", render: (x) => x.q },
      { label: "Price", render: (x) => x.p },
      { label: "Min. order", render: (x) => x.moq },
      { label: "Views", render: (x) => x.views || "—" },
      { label: "Published", render: (x) => fd(x.d) },
      { label: "Status", render: (x) => <Pill tone={x.c}>{x.st}</Pill> },
    ],
    detail: {
      top: () => <PhotosCard n={3} />,
      actions: (x) =>
        x.st === "Unpublished" ? null : (
          <>
            <button className="btn" type="button" onClick={() => toast("Card opened for editing")}>
              Edit
            </button>
            <button className="btn r" type="button" onClick={() => unpublish(x)}>
              Unpublish
            </button>
          </>
        ),
    },
  };
}

function dealsConfig(items: EscrowDeal[], role: Role): ListConfig<EscrowDeal> {
  const ship = (x: EscrowDeal) => {
    useStock.getState().ship(x.id);
    toast("Shipping documents uploaded");
  };
  return {
    key: "mdeals",
    head: "Incoming purchase requests",
    dateLabel: "Delivery due",
    items,
    title: (x) => x.item,
    sub: (x) => `${x.id} · ${x.b}`,
    status: (x) => <StagePill x={x} />,
    tone: (x) => escTone(x.st),
    group: (x) => ESC[x.st],
    groups: ESC,
    cols: [
      { label: "Deal", render: (x) => <b>{x.id}</b> },
      { label: "Item", render: (x) => x.item, hideInDetail: true },
      { label: "Buyer", render: (x) => x.b },
      { label: "Amount", render: (x) => usd(x.amt), className: "r num" },
      { label: "Opened", render: (x) => fd(x.d0) },
      { label: "Escrow stage", render: (x) => <StagePill x={x} /> },
    ],
    detail: {
      top: (x) => (
        <EscrowCard x={x}>
          {`You receive ${usd(x.amt * 0.99)} after the buyer confirms receipt and a moderator checks the documents. Platform fee 1%: ${usd(x.amt * 0.01)}.`}
        </EscrowCard>
      ),
      extra: (x) => (
        <DocsCard
          title="Documents"
          rows={[
            ["Shipping documents", "Factory", x.st >= 2 ? "Uploaded" : "Needed", x.st >= 2 ? "ok" : "wa"],
            ["Signed acceptance act and photos", "Buyer", x.st >= 3 ? "Uploaded" : "Waiting", x.st >= 3 ? "ok" : "nt"],
          ]}
        />
      ),
      side: (x) => <DealChat x={x} role={role} />,
      actions: (x) =>
        x.st === 1 ? (
          <button className="btn m" type="button" onClick={() => ship(x)}>
            Upload shipping docs
          </button>
        ) : null,
    },
  };
}

export default function MakerStock() {
  const { role, view, rest } = useRoute();
  const cards = useStock((s) => s.cards);
  const deals = useStock((s) => s.deals);
  const cardsCfg = useMemo(() => cardsConfig(cards), [cards]);
  const dealsCfg = useMemo(() => dealsConfig(deals, role), [deals, role]);

  const id = rest[0];
  if (id) {
    if (deals.some((x) => sameId(id, x.id))) return <DetailPage config={dealsCfg} id={id} />;
    const found = cards.some((x) => sameId(id, x.id));
    return <DetailPage config={cardsCfg} id={id} backLabel={found ? undefined : navLabel(role, view)} />;
  }

  return (
    <Page
      title="Stock Place"
      sub="Sell overstock and seconds on special terms. Each card is paid per placement; photos go through moderation first. Payments run through escrow with a 1% platform fee."
      actions={
        <button className="btn m" type="button" onClick={() => openModal(<AddStockDialog />, { wide: true })}>
          <Icon name="plus" /> Add stock card
        </button>
      }
    >
      <ListView config={cardsCfg} />
      <div style={{ height: 22 }}></div>
      <ListView config={dealsCfg} />
    </Page>
  );
}
