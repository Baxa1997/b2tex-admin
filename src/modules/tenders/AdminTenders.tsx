"use client";
/**
 * Admin → Tender (/admin/tenders, /admin/tenders/{code}): every tender on the
 * platform, and the card of one: the brief, the terms and the buyer's files,
 * and every proposal with the factory's name. Staff read everything, at any
 * time, and can close a tender with a reason the buyer reads; they change
 * nothing else.
 *
 * Data: /api/tenders (ucode tables `tender`, `tender_proposal`, `tender_file`).
 */
import { useMemo } from "react";
import Link from "next/link";
import { OTHER_CHOSEN, PROPOSAL_STATUS, REJECT_REASONS, STAGE, TENDER_FEE, TENDER_STAGES, inTashkent, money, priceText, type Proposal, type Tender, type TenderDetails, type TenderList } from "@/data/tenders";
import { api, messageOf, useApi } from "@/core/api";
import { navLabel } from "@/core/nav";
import { useRoute } from "@/core/route";
import { openModal, toast } from "@/core/store/ui";
import { Icon, ListView, LoadError, Loading, Page, Pill, RecordPage, SimpleTable, TableCard, type ListConfig } from "@/ui";
import { CommentDialog, day } from "@/modules/companies/real";
import { OrderLink } from "@/modules/tracking/OrderLink";
import { Category, ConditionsCard, FileList, ProposalBody, ProposalFactory, SpecCards, StageStrip, deadlineText, meetsText, proposalTier, quantityText, stagePill, targetText } from "./Brief";

const buyerOf = (x: Tender) => [x.buyer.name, x.buyer.country].filter(Boolean).join(", ");
const valueText = (x: Tender) => (x.value == null ? "—" : money(x.value));
const feeText = (x: Tender) => (x.value == null ? "—" : money(x.value * TENDER_FEE));

export default function AdminTenders() {
  const { rest } = useRoute();
  const { data, error, reload } = useApi<TenderList>("/api/tenders");
  const items = data?.tenders;

  const config = useMemo<ListConfig<Tender>>(
    () => ({
      key: "atender",
      items: items ?? [],
      id: (x) => x.code,
      title: (x) => <bdi data-noi18n>{`${x.code} · ${x.title}`}</bdi>,
      titleText: (x) => `${x.code} ${x.title}`,
      titleTyped: true,
      sub: (x) => <bdi data-noi18n>{buyerOf(x)}</bdi>,
      status: stagePill,
      tone: (x) => STAGE[x.stage][1],
      group: (x) => STAGE[x.stage][0],
      groups: TENDER_STAGES.map((s) => STAGE[s][0]),
      date: (x) => inTashkent(x.deadlineAt).date,
      start: (x) => x.createdAt.slice(0, 10),
      dateLabel: "Deadline",
      empty: "No tenders yet. A buyer publishes one under My tenders.",
      cardKv: (x) => [
        ["Order value", valueText(x)],
        ["Proposals", x.proposals],
      ],
      cols: [
        {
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
        },
        { label: "Buyer", typed: true, text: buyerOf, render: (x) => <bdi data-noi18n>{buyerOf(x)}</bdi> },
        { label: "Quantity", render: (x) => <span className="num">{quantityText(x)}</span>, text: quantityText },
        { label: "Order value", render: valueText, className: "r num" },
        { label: "Fee 1%", render: feeText, className: "r num" },
        { label: "Proposals", render: (x) => x.proposals, className: "r num" },
        { label: "Deadline", render: (x) => deadlineText(x.deadlineAt) },
        { label: "Stage", render: stagePill, text: (x) => STAGE[x.stage][0] },
      ],
    }),
    [items]
  );

  if (rest[0]) return <TenderCard key={rest[0]} code={rest[0]} list={items ?? []} onChanged={reload} />;
  return (
    <Page live title="Tender" sub="Every tender on the platform with its stage and proposals. The fee is 1% of the order value, counted when the buyer chooses a supplier; the portal does not charge it.">
      {items ? <ListView config={config} /> : error ? <LoadError error={error} reload={reload} /> : <Loading kind="list" />}
    </Page>
  );
}

function TenderCard({ code, list, onChanged }: { code: string; list: Tender[]; onChanged: () => void }) {
  const { role, view, link } = useRoute();
  const path = `/api/tenders/${encodeURIComponent(code)}`;
  const { data, error, reload, setData } = useApi<TenderDetails>(path);
  const back = link("tenders");
  const backLabel = navLabel(role, view);

  if (!data)
    return (
      <Page
        live
        eyebrow={
          <Link className="back" href={back}>
            {`← ${backLabel}`}
          </Link>
        }
        title={error?.status === 404 ? "Item not found" : "Tender"}
        sub={error?.status === 404 ? "It may have been removed or renamed." : undefined}
      >
        {error?.status === 404 ? null : error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const { tender: t, spec, conditions, files } = data;
  const proposals = data.proposals ?? [];
  const i = list.findIndex((x) => x.code === t.code);
  const pager = i > -1 ? { prev: list[i - 1] ? link("tenders", list[i - 1].code) : undefined, next: list[i + 1] ? link("tenders", list[i + 1].code) : undefined, index: i, total: list.length } : undefined;
  const open = t.stage === "collecting" || t.stage === "review";

  const close = async (reason: string) => {
    try {
      setData(await api<TenderDetails>(path, { body: { action: "close", reason } }));
      onChanged();
      toast("Tender closed");
    } catch (e) {
      void reload();
      toast(messageOf(e));
    }
  };

  return (
    <RecordPage
      live
      tabKey="atender"
      back={back}
      backLabel={backLabel}
      pager={pager}
      avatar={<Icon name="tender" />}
      eyebrow={`Tender · ${t.code}`}
      title={<bdi data-noi18n>{t.title}</bdi>}
      badges={stagePill(t)}
      meta={[
        [
          "user",
          t.buyer.code ? (
            <Link key="b" href={link("buyers", t.buyer.code)} data-noi18n>
              {buyerOf(t)}
            </Link>
          ) : (
            <bdi key="b" data-noi18n>
              {buyerOf(t)}
            </bdi>
          ),
        ],
        ["event", `Deadline ${deadlineText(t.deadlineAt)}`],
      ]}
      stats={[
        ["Quantity", quantityText(t)],
        ["Target price", targetText(t)],
        ["Order value", valueText(t)],
        ["Fee 1%", feeText(t)],
        ["Proposals", t.proposals],
        ["Shortlisted", t.shortlisted],
      ]}
      actions={
        open ? (
          <button
            className="btn r"
            type="button"
            onClick={() => openModal(<CommentDialog title="Close tender" label="Reason (the buyer reads it; factories only see that B2Tex closed the tender)" action="Close tender" onSubmit={close} />)}
          >
            Close tender
          </button>
        ) : t.stage === "awarded" ? (
          <OrderLink tender={t.code} order={data.order} className="btn m" />
        ) : null
      }
      afterHead={
        t.stage === "closed" ? (
          <div className="note" style={{ marginTop: 14 }}>
            <b>{t.closedBy === "staff" ? "B2Tex closed this tender" : "The buyer closed this tender"}</b>
            <div>
              {day(t.closedAt)}
              {data.closeReason ? " · " : null}
              {data.closeReason ? <bdi data-noi18n>{data.closeReason}</bdi> : null}
            </div>
          </div>
        ) : null
      }
      tabs={[
        {
          id: "brief",
          label: "Brief",
          content: (
            <div className="g">
              <div className="card">
                <div className="eb">
                  <Category path={t.category} />
                </div>
                <StageStrip tender={t} />
              </div>
              <ConditionsCard tender={t} conditions={conditions} />
              {files.length ? (
                <div className="card">
                  <h3 style={{ marginBottom: 8 }}>Files from the buyer</h3>
                  <FileList code={t.code} files={files} />
                </div>
              ) : null}
            </div>
          ),
        },
        {
          id: "spec",
          label: "Technical requirements",
          content: (
            <div className="g">
              <SpecCards spec={spec} />
            </div>
          ),
        },
        {
          id: "props",
          label: "Proposals",
          count: proposals.length || undefined,
          content: (
            <>
              <TableCard title="Commercial proposals">
                <SimpleTable<Proposal>
                  rows={proposals}
                  empty="No proposals yet."
                  cols={[
                    { label: "Factory", render: (p) => <ProposalFactory f={p.factory} href={link("manufacturers", p.factory.code)} /> },
                    {
                      label: "Passport",
                      render: (p) => (
                        <>
                          {proposalTier(p)}
                          {p.factory.listed ? null : (
                            <>
                              {" "}
                              <Pill tone="no">Not listed</Pill>
                            </>
                          )}
                        </>
                      ),
                    },
                    { label: "Price", render: (p) => priceText(p.unitPrice), className: "r num" },
                    { label: "Lead time", render: (p) => `${p.bulkLeadDays} days` },
                    { label: "Meets requirements", render: meetsText },
                    { label: "Sent", render: (p) => day(p.sentAt) },
                    {
                      label: "Status",
                      render: (p) => (
                        <>
                          <Pill tone={PROPOSAL_STATUS[p.status][1]}>{PROPOSAL_STATUS[p.status][0]}</Pill>
                          {p.status === "rejected" ? (
                            <div className="sm mut" style={{ marginTop: 4 }}>
                              {p.rejectReason === OTHER_CHOSEN || (REJECT_REASONS as readonly string[]).includes(p.rejectReason) ? p.rejectReason : <bdi data-noi18n>{p.rejectReason}</bdi>}
                            </div>
                          ) : null}
                        </>
                      ),
                    },
                  ]}
                />
                {t.stage === "collecting" && proposals.length ? (
                  <p className="sm mut" style={{ marginTop: 12 }}>
                    The buyer reads these only after the deadline; until then factories can still change them.
                  </p>
                ) : null}
              </TableCard>
              {proposals.map((p) => (
                <div key={p.id} className="card" style={{ marginTop: 16 }}>
                  <div className="ch">
                    <h3>
                      <bdi data-noi18n>{p.factory.name || p.factory.code}</bdi>
                    </h3>
                    <Pill tone={PROPOSAL_STATUS[p.status][1]}>{PROPOSAL_STATUS[p.status][0]}</Pill>
                  </div>
                  <ProposalBody code={t.code} p={p} spec={spec} />
                </div>
              ))}
            </>
          ),
        },
      ]}
    />
  );
}
