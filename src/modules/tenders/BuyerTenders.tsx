"use client";
/**
 * Buyer → My tenders (/buyer/tenders, /buyer/tenders/{code}): the company's
 * tenders, and the page of one: its progress, the proposals with the buyer's
 * decisions (ask for a sample, reject with a reason, choose the winner), the
 * specification, the terms and the files.
 *
 * Data: /api/tenders (ucode tables `tender`, `tender_proposal`, `tender_file`).
 * Proposals are sealed until the deadline: before it the server sends their
 * number only. A factory's name is shown once the buyer's company has opened
 * its passport, as in the catalog.
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import { OTHER_CHOSEN, REJECT_REASONS, STAGE, TENDER_FEE, TENDER_RULES, TENDER_SLOTS, TENDER_STAGES, inTashkent, money, priceText, type Proposal, type Tender, type TenderDetails, type TenderList } from "@/data/tenders";
import { factoryName } from "@/data/factories";
import { ApiError, api, messageOf, useApi } from "@/core/api";
import { navLabel } from "@/core/nav";
import { href, useRoute } from "@/core/route";
import { refreshCounts } from "@/core/store/counts";
import { closeModal, openModal, toast, useTab } from "@/core/store/ui";
import { Icon, ListView, LoadError, Loading, ModalFrame, Page, Pill, Select, Tabs, type ListConfig } from "@/ui";
import { FormError, day } from "@/modules/companies/real";
import { OrderLink } from "@/modules/tracking/OrderLink";
import { Category, ConditionsCard, FilesCard, ProposalBody, ProposalFactory, SpecCards, StageStrip, deadlineText, meetsText, proposalTier, quantityText, stagePill, targetText } from "./Brief";

/** Runs an action on the tender. Resolves to "" or to the text of what went wrong. */
type Act = (body: Record<string, unknown>) => Promise<string>;

export default function BuyerTenders() {
  const { rest, go } = useRoute();
  const { data, error, reload } = useApi<TenderList>("/api/tenders");
  const items = data?.tenders;

  const config = useMemo<ListConfig<Tender>>(
    () => ({
      key: "btenders",
      items: items ?? [],
      id: (x) => x.code,
      title: (x) => <bdi data-noi18n>{x.title}</bdi>,
      titleText: (x) => x.title,
      titleTyped: true,
      sub: (x) => <bdi data-noi18n>{x.code}</bdi>,
      status: stagePill,
      tone: (x) => STAGE[x.stage][1],
      group: (x) => STAGE[x.stage][0],
      groups: TENDER_STAGES.map((s) => STAGE[s][0]),
      date: (x) => inTashkent(x.deadlineAt).date,
      start: (x) => x.createdAt.slice(0, 10),
      dateLabel: "Deadline",
      empty: "No tenders yet. Create one to collect proposals from factories.",
      cardKv: (x) => [
        ["Quantity", quantityText(x)],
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
        { label: "Quantity", render: (x) => <span className="num">{quantityText(x)}</span>, text: quantityText },
        { label: "Target price", render: targetText },
        { label: "Order value", render: (x) => (x.value == null ? "—" : money(x.value)), className: "r num" },
        { label: "Deadline", render: (x) => deadlineText(x.deadlineAt) },
        { label: "Stage", render: stagePill, text: (x) => STAGE[x.stage][0] },
        { label: "Proposals", render: (x) => x.proposals, className: "r num" },
      ],
    }),
    [items]
  );

  if (rest[0]) return <TenderPage key={rest[0]} code={rest[0]} onChanged={reload} />;
  return (
    <Page
      live
      title="My tenders"
      sub="Verified and audited factories answer with a proposal. You read the proposals once the deadline has passed and choose a supplier; the fee is 1% of the order value, due only then."
      actions={
        <button className="btn m" type="button" onClick={() => go("new-tender")}>
          <Icon name="plus" /> Create new tender
        </button>
      }
    >
      {items ? <ListView config={config} /> : error ? <LoadError error={error} reload={reload} /> : <Loading kind="list" />}
    </Page>
  );
}

function TenderPage({ code, onChanged }: { code: string; onChanged: () => void }) {
  const { role, view, link } = useRoute();
  const path = `/api/tenders/${encodeURIComponent(code)}`;
  const { data, error, reload, setData } = useApi<TenderDetails>(path);
  const [tab, setTab] = useTab("btender", "props", ["props", "spec", "terms"]);
  const backLink = (
    <Link className="back" href={link("tenders")}>
      {`← ${navLabel(role, view)}`}
    </Link>
  );

  if (!data)
    return (
      <Page live eyebrow={backLink} title={error?.status === 404 ? "Item not found" : "Tender"} sub={error?.status === 404 ? "It may have been removed or renamed." : undefined}>
        {error?.status === 404 ? null : error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const { tender: t, spec, conditions, files, proposals } = data;
  const changed = (d: TenderDetails) => {
    setData(d);
    onChanged();
    refreshCounts();
  };
  const act: Act = async (body) => {
    try {
      changed(await api<TenderDetails>(path, { body }));
      return "";
    } catch (e) {
      // The deadline may have passed or something else changed meanwhile: show what is true now.
      void reload();
      return messageOf(e);
    }
  };
  const open = t.stage === "collecting" || t.stage === "review";
  const winner = proposals?.find((p) => p.status === "won");

  return (
    <Page
      live
      eyebrow={
        <>
          {backLink}
          {" · "}
          <bdi data-noi18n>{t.code}</bdi>
        </>
      }
      title={<bdi data-noi18n>{t.title}</bdi>}
      sub={
        <>
          <Category path={t.category} />
          {" · "}
          {quantityText(t)}
        </>
      }
      actions={
        <>
          {stagePill(t)}
          {open ? (
            <button className="btn r" type="button" onClick={() => openModal(<CloseDialog act={act} />)}>
              Close tender
            </button>
          ) : null}
        </>
      }
    >
      <div className="card">
        <h3>Progress</h3>
        <StageStrip tender={t} />
        <p className="sm mut" style={{ marginTop: 14 }}>
          {t.stage === "awarded" && t.value != null
            ? `Platform fee on this award: ${money(t.value * TENDER_FEE)} (1% of ${money(t.value)}).`
            : t.value != null
              ? `Platform fee if you choose a supplier at the target price: ${money(t.value * TENDER_FEE)} (1%).`
              : "The platform fee is 1% of the order value, due only when you choose a supplier."}
        </p>
      </div>

      {t.stage === "closed" ? (
        <div className="note" style={{ marginTop: 16 }}>
          <b>{t.closedBy === "staff" ? "B2Tex closed this tender" : "You closed this tender"}</b>
          <div>
            {day(t.closedAt)}
            {data.closeReason ? " · " : null}
            {data.closeReason ? <bdi data-noi18n>{data.closeReason}</bdi> : null}
          </div>
        </div>
      ) : null}
      {winner ? (
        <div className="tnwin me" style={{ marginTop: 16 }}>
          <Icon name="star" />
          <div>
            <b>
              {"Winner: "}
              <bdi data-noi18n>{factoryName(winner.factory)}</bdi>
            </b>
            <span className="sm mut">{`${priceText(winner.unitPrice)} / pc · chosen ${day(t.awardedAt)}`}</span>
          </div>
          <div style={{ marginLeft: "auto" }}>
            <OrderLink tender={t.code} order={data.order} className="btn m s" />
          </div>
        </div>
      ) : null}

      <Tabs
        style={{ marginTop: 18 }}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "props", label: "Proposals", count: t.proposals },
          { id: "spec", label: "Technical requirements" },
          { id: "terms", label: "Conditions and files" },
        ]}
      />
      {tab === "props" ? (
        <Proposals data={data} act={act} />
      ) : tab === "spec" ? (
        <div className="g">
          <SpecCards spec={spec} />
        </div>
      ) : (
        <div className="g">
          <ConditionsCard tender={t} conditions={conditions} />
          <FilesCard
            code={t.code}
            title="Files"
            files={files}
            slots={TENDER_SLOTS}
            canChange={t.stage === "collecting"}
            empty={t.stage === "collecting" ? "No files yet. Attach the size chart, patterns or reference photos." : "No files were attached."}
            onChanged={changed}
          />
        </div>
      )}
    </Page>
  );
}

/** The proposals of the tender, with the buyer's decision on each. */
function Proposals({ data, act }: { data: TenderDetails; act: Act }) {
  const { tender: t, proposals } = data;
  const [busy, setBusy] = useState("");

  if (!proposals)
    return (
      <div className="card">
        <h3>Proposals are sealed until the deadline</h3>
        <p className="mut" style={{ marginTop: 8 }}>
          {t.proposals === 1 ? "1 proposal received so far." : `${t.proposals} proposals received so far.`}
        </p>
        <p className="mut" style={{ marginTop: 6 }}>{`You can read them from ${deadlineText(t.deadlineAt)}, Tashkent time. Until then factories can still change them.`}</p>
      </div>
    );
  if (!proposals.length) return <div className="card empty">No proposals were received.</div>;

  const deciding = t.stage === "review";
  const shortlist = async (p: Proposal) => {
    if (busy) return;
    setBusy(p.id);
    toast((await act({ action: "shortlist", proposal: p.id })) || "Sample requested");
    setBusy("");
  };
  const full = proposals.filter((p) => p.status === "shortlisted").length >= TENDER_RULES.maxShortlist;

  return (
    <div className="card">
      {/* No heading: the tab above already says "Proposals". */}
      {deciding ? (
        <div className="ch">
          <span className="sm mut">{`Ask up to ${TENDER_RULES.maxShortlist} factories for a sample, then choose one winner.`}</span>
        </div>
      ) : null}
      <div className="scroll">
        <table className="stack">
          <thead>
            <tr>
              <th>Factory</th>
              <th>Passport</th>
              <th className="r">Price</th>
              <th>Lead time</th>
              <th>Meets requirements</th>
              <th>Decision</th>
            </tr>
          </thead>
          <tbody>
            {proposals.map((p) => (
              <tr key={p.id}>
                <td>
                  <ProposalFactory f={p.factory} href={href("buyer", "manufacturers", p.factory.code)} />
                  <button className="lnk" type="button" onClick={() => openModal(<DetailsDialog code={t.code} p={p} data={data} />, { wide: true })}>
                    Details
                  </button>
                </td>
                <td>{proposalTier(p)}</td>
                <td className="r num">{priceText(p.unitPrice)}</td>
                <td>{`${p.bulkLeadDays} days`}</td>
                <td>{meetsText(p)}</td>
                <td>
                  {p.status === "won" ? (
                    <Pill tone="ok">Winner</Pill>
                  ) : p.status === "rejected" ? (
                    <>
                      <Pill tone="no">Rejected</Pill>
                      <div className="sm mut" style={{ marginTop: 4 }}>
                        {/* One of the usual reasons is translated; the buyer's own words are shown as written. */}
                        {p.rejectReason === OTHER_CHOSEN || (REJECT_REASONS as readonly string[]).includes(p.rejectReason) ? p.rejectReason : <bdi data-noi18n>{p.rejectReason}</bdi>}
                      </div>
                    </>
                  ) : (
                    <>
                      {p.status === "shortlisted" ? (
                        <div style={{ marginBottom: deciding ? 8 : 0 }}>
                          <Pill tone="wa">Sample requested</Pill>
                          <div className="sm mut" style={{ marginTop: 4 }}>
                            {p.sampleSentAt ? `Sample sent ${day(p.sampleSentAt)}` : "Sample not sent yet"}
                          </div>
                        </div>
                      ) : deciding ? null : (
                        <Pill>Under review</Pill>
                      )}
                      {deciding ? (
                        <div className="acts">
                          {p.status === "sent" ? (
                            <button className="btn s" type="button" disabled={Boolean(busy) || full} title={full ? "Five factories are already asked for a sample." : undefined} onClick={() => shortlist(p)}>
                              Request sample
                            </button>
                          ) : null}
                          <button className="btn m s" type="button" onClick={() => openModal(<AwardDialog p={p} tender={t} act={act} />)}>
                            Choose as winner
                          </button>
                          <button className="btn s r" type="button" onClick={() => openModal(<RejectDialog p={p} act={act} />)}>
                            Reject
                          </button>
                        </div>
                      ) : null}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sm mut" style={{ marginTop: 12 }}>
        A factory is shown by its number until your company opens its passport. Open the passport to see who it is and to write to it.
      </p>
    </div>
  );
}

/** Everything one proposal says. */
function DetailsDialog({ code, p, data }: { code: string; p: Proposal; data: TenderDetails }) {
  return (
    <ModalFrame
      title={
        <>
          {"Proposal"}
          {" · "}
          <bdi data-noi18n>{factoryName(p.factory)}</bdi>
        </>
      }
      footer={
        <button className="btn" type="button" onClick={closeModal}>
          Close
        </button>
      }
    >
      <ProposalBody code={code} p={p} spec={data.spec} />
    </ModalFrame>
  );
}

const OTHER = "other";

/** Reject a proposal with a reason the factory reads: one of the usual ones, or the buyer's own words. */
function RejectDialog({ p, act }: { p: Proposal; act: Act }) {
  const [pick, setPick] = useState<string>(REJECT_REASONS[0]);
  const [own, setOwn] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const reject = async () => {
    if (busy) return;
    const reason = pick === OTHER ? own.trim() : pick;
    if (!reason) return setError(messageOf(new ApiError(400, "reason_required")));
    setBusy(true);
    const problem = await act({ action: "reject", proposal: p.id, reason });
    if (problem) {
      setError(problem);
      return setBusy(false);
    }
    closeModal();
    toast("Proposal rejected · reason sent");
  };

  return (
    <ModalFrame
      title="Reject proposal"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn r" type="button" disabled={busy} onClick={reject}>
            Reject
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld w">
          <label htmlFor="rr">
            Reason <em>*</em> (the factory will see it)
          </label>
          <Select id="rr" value={pick} onChange={setPick} options={[...REJECT_REASONS.map((x): [string, string] => [x, x]), [OTHER, "Another reason"]]} />
        </div>
        {pick === OTHER ? (
          <div className="fld w">
            <label htmlFor="rr-own">Your reason</label>
            <input className="in" id="rr-own" maxLength={200} value={own} onChange={(e) => setOwn(e.target.value)} />
          </div>
        ) : null}
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}

/** Choose the winner. The factory's passport must be open: a deal needs both sides known. */
function AwardDialog({ p, tender: t, act }: { p: Proposal; tender: Tender; act: Act }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const value = t.quantity * Number(p.unitPrice);

  const award = async () => {
    if (busy) return;
    setBusy(true);
    const problem = await act({ action: "award", proposal: p.id });
    if (problem) {
      setError(problem);
      return setBusy(false);
    }
    closeModal();
    toast("Winner chosen · the other factories are told");
  };

  return (
    <ModalFrame
      title="Choose the winner"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          {p.factory.unlocked ? (
            <button className="btn m" type="button" disabled={busy} onClick={award}>
              Choose as winner
            </button>
          ) : (
            <Link className="btn m" href={href("buyer", "manufacturers", p.factory.code)} onClick={closeModal}>
              Open the passport
            </Link>
          )}
        </>
      }
    >
      <p>
        <b data-noi18n>{factoryName(p.factory)}</b>
        {" · "}
        {`${priceText(p.unitPrice)} / pc`}
        {" · "}
        {`${p.bulkLeadDays} days`}
      </p>
      {p.factory.unlocked ? (
        <>
          <p className="mut" style={{ marginTop: 10 }}>
            Every other proposal is rejected and its factory is told that another supplier was chosen. This cannot be undone.
          </p>
          <p className="mut" style={{ marginTop: 6 }}>{`Order value ${money(value)} · platform fee ${money(value * TENDER_FEE)} (1%).`}</p>
        </>
      ) : (
        <p className="mut" style={{ marginTop: 10 }}>
          Open this factory&apos;s passport first: you see who it is and how to reach it, and can then choose it as the winner.
        </p>
      )}
      <FormError text={error} />
    </ModalFrame>
  );
}

/** Close the tender without a winner. The reason is optional and stays with the buyer and B2Tex. */
function CloseDialog({ act }: { act: Act }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const close = async () => {
    if (busy) return;
    setBusy(true);
    const problem = await act({ action: "close", reason });
    if (problem) {
      setError(problem);
      return setBusy(false);
    }
    closeModal();
    toast("Tender closed");
  };

  return (
    <ModalFrame
      title="Close tender"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn r" type="button" disabled={busy} onClick={close}>
            Close tender
          </button>
        </>
      }
    >
      <p className="mut">The tender ends without a winner. Factories that answered see that you closed it. This cannot be undone.</p>
      <div className="fld" style={{ marginTop: 12 }}>
        <label htmlFor="ct-r">Reason (factories do not see it)</label>
        <input className="in" id="ct-r" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}
