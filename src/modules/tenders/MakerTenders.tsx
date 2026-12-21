"use client";
/**
 * Maker → Tenders (/maker/tenders): "Current tenders" (the ones that still
 * take proposals) and "My tenders" (the ones this factory answered).
 * /maker/tenders/{code} opens the tender's page.
 *
 * Data: GET /api/tenders. A factory never gets another factory's proposal:
 * only how many there are.
 */
import { useMemo } from "react";
import { STAGE, inTashkent, myStanding, type Tender, type TenderList } from "@/data/tenders";
import { useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { useTab } from "@/core/store/ui";
import { ListView, LoadError, Loading, Page, Pill, Tabs, type Column, type ListConfig } from "@/ui";
import { day } from "@/modules/companies/real";
import { PaymentText, deadlineText, quantityText, targetText, timeLeft } from "./Brief";
import { MakerTenderPage } from "./MakerTenderPage";

const buyerOf = (x: Tender) => [x.buyer.name, x.buyer.country].filter(Boolean).join(", ");
/** How long proposals are still taken: "5 days left", or hours on the last day. */
const leftText = (x: Tender) => {
  const { days, hours } = timeLeft(x.deadlineAt);
  return days ? `${days} days left` : `${hours} hours left`;
};
const MY_GROUPS = ["Proposal sent", "Sample invitation", "Sample sent", "Winner", "Rejected", "Tender closed"];

const tenderCol: Column<Tender> = {
  label: "Tender",
  typed: true,
  hideInDetail: true,
  text: (x) => x.title,
  render: (x) => (
    <>
      <b data-noi18n>{x.code}</b>
      <div className="sm mut" data-noi18n>
        {x.title}
      </div>
    </>
  ),
};
const buyerCol: Column<Tender> = { label: "Buyer", typed: true, text: buyerOf, render: (x) => <bdi data-noi18n>{buyerOf(x)}</bdi> };

export default function MakerTenders() {
  const { rest } = useRoute();
  const { data, error, reload } = useApi<TenderList>("/api/tenders");
  const [tab, setTab] = useTab("tenders", "cur", ["cur", "my"]);
  const all = data?.tenders;
  const cur = useMemo(() => (all ?? []).filter((x) => x.stage === "collecting"), [all]);
  const my = useMemo(() => (all ?? []).filter((x) => x.mine), [all]);

  const curConfig = useMemo<ListConfig<Tender>>(
    () => ({
      key: "mtcur",
      head: "Current tenders",
      items: cur,
      id: (x) => x.code,
      title: (x) => <bdi data-noi18n>{x.title}</bdi>,
      titleText: (x) => x.title,
      titleTyped: true,
      sub: (x) => <bdi data-noi18n>{`${x.code} · ${buyerOf(x)}`}</bdi>,
      status: (x) => (x.mine ? <Pill tone="ok">Proposal sent</Pill> : <Pill tone="wa">{leftText(x)}</Pill>),
      tone: (x) => (x.mine ? "ok" : "wa"),
      group: (x) => (x.mine ? "Proposal sent" : "Open for proposals"),
      groups: ["Open for proposals", "Proposal sent"],
      date: (x) => inTashkent(x.deadlineAt).date,
      start: (x) => x.createdAt.slice(0, 10),
      dateLabel: "Deadline",
      empty: "No tender takes proposals at the moment.",
      cardKv: (x) => [
        ["Quantity", quantityText(x)],
        ["Target price", targetText(x)],
      ],
      cols: [
        tenderCol,
        buyerCol,
        { label: "Quantity", render: (x) => <span className="num">{quantityText(x)}</span>, text: quantityText },
        { label: "Target price", render: targetText },
        { label: "Incoterms", render: (x) => x.incoterms || "—" },
        { label: "Payment", render: (x) => <PaymentText t={x} />, text: (x) => x.payment },
        { label: "Published", render: (x) => day(x.createdAt) },
        { label: "Deadline", render: (x) => <span className="num">{deadlineText(x.deadlineAt)}</span>, text: (x) => deadlineText(x.deadlineAt) },
      ],
    }),
    [cur]
  );

  const myConfig = useMemo<ListConfig<Tender>>(() => {
    const standing = (x: Tender) => myStanding(x.mine!, x.stage);
    return {
      key: "mtmy",
      head: "My tenders",
      items: my,
      id: (x) => x.code,
      title: (x) => <bdi data-noi18n>{x.title}</bdi>,
      titleText: (x) => x.title,
      titleTyped: true,
      sub: (x) => <bdi data-noi18n>{`${x.code} · ${buyerOf(x)}`}</bdi>,
      status: (x) => <Pill tone={standing(x)[1]}>{standing(x)[0]}</Pill>,
      tone: (x) => standing(x)[1],
      group: (x) => standing(x)[0],
      groups: MY_GROUPS,
      date: (x) => inTashkent(x.deadlineAt).date,
      start: (x) => x.mine!.sentAt.slice(0, 10),
      dateLabel: "Deadline",
      empty: "You have not answered a tender yet. Open one under Current tenders and send your proposal.",
      cardKv: (x) => [
        ["Quantity", quantityText(x)],
        ["Tender", STAGE[x.stage][0]],
      ],
      cols: [
        tenderCol,
        buyerCol,
        { label: "Status", render: (x) => <Pill tone={standing(x)[1]}>{standing(x)[0]}</Pill>, text: (x) => standing(x)[0] },
        { label: "Proposal sent", render: (x) => day(x.mine!.sentAt) },
        { label: "Deadline", render: (x) => deadlineText(x.deadlineAt) },
      ],
    };
  }, [my]);

  if (rest[0]) return <MakerTenderPage key={rest[0]} code={rest[0]} onChanged={reload} />;

  return (
    <Page live title="Tenders" sub="Verified and audited factories take part. A proposal carries your price and lead time; a PDF presentation and a sample photo help the buyer choose. Answering is free.">
      {all ? (
        <>
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "cur", label: "Current tenders", count: cur.length },
              { id: "my", label: "My tenders", count: my.length },
            ]}
          />
          {tab === "cur" ? <ListView config={curConfig} noHead /> : <ListView config={myConfig} noHead />}
        </>
      ) : error ? (
        <LoadError error={error} reload={reload} />
      ) : (
        <Loading kind="list" />
      )}
    </Page>
  );
}
