"use client";
/**
 * A tender's page for a factory (/maker/tenders/{code}): the progress strip,
 * the tabs "Technical requirements" / "Participate" (or "My proposal") /
 * "Status and winner", and the status card with the countdown to the deadline.
 *
 * Data: /api/tenders/{code}. The factory sends, changes and withdraws its
 * proposal until the deadline; once asked for a sample it says when it has
 * sent it. It never sees another factory's proposal.
 */
import { useState } from "react";
import Link from "next/link";
import { INCOTERMS } from "@/data/requests";
import { FILE_RULES } from "@/data/passport";
import { MY_STEPS, OTHER_CHOSEN, PROPOSAL_PAYMENTS, PROPOSAL_SLOTS, REJECT_REASONS, STAGE, myStanding, priceText, toPrice, type NewProposal, type Proposal, type TenderDetails } from "@/data/tenders";
import { ApiError, api, messageOf, useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { refreshCounts } from "@/core/store/counts";
import { closeModal, openModal, toast, useTab } from "@/core/store/ui";
import { Icon, LoadError, Loading, ModalFrame, Page, Pill, Select, Steps, Tabs } from "@/ui";
import { cx } from "@/lib/format";
import { FormError, day } from "@/modules/companies/real";
import { OrderLink } from "@/modules/tracking/OrderLink";
import { Category, ConditionsCard, FileList, FilesCard, ProposalBody, SpecCards, StageStrip, deadlineText, quantityText, timeLeft } from "./Brief";

const pad2 = (n: number) => String(n).padStart(2, "0");

export function MakerTenderPage({ code, onChanged }: { code: string; onChanged: () => void }) {
  const { link } = useRoute();
  const path = `/api/tenders/${encodeURIComponent(code)}`;
  const { data, error, reload, setData } = useApi<TenderDetails>(path);
  const [tab, setTab] = useTab("tnd", "req", ["req", "apply", "res"]);
  const [editing, setEditing] = useState(false);
  const back = (
    <Link className="btn s" href={link("tenders")}>
      ← Tenders
    </Link>
  );

  if (!data)
    return (
      <Page live title={error?.status === 404 ? "Item not found" : "Tender"} sub={error?.status === 404 ? "This tender no longer takes proposals, or it was removed." : undefined} actions={back}>
        {error?.status === 404 ? null : error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const { tender: t, spec, conditions, files, mine, cannotAnswer } = data;
  const changed = (d: TenderDetails) => {
    setData(d);
    onChanged();
    refreshCounts();
  };
  /** Runs an action on the tender; the answer is the page's new state. Resolves to "" or the error text. */
  const act = async (body: Record<string, unknown>) => {
    try {
      changed(await api<TenderDetails>(path, { body }));
      return "";
    } catch (e) {
      // The deadline may have passed meanwhile: show what is true now.
      void reload();
      return messageOf(e);
    }
  };
  const buyer = [t.buyer.name, t.buyer.country].filter(Boolean).join(", ");

  return (
    <Page
      live
      eyebrow={`Tender · ${t.code}`}
      title={<bdi data-noi18n>{t.title}</bdi>}
      sub={
        <>
          <bdi data-noi18n>{buyer}</bdi>
          {t.buyer.role ? " · " : null}
          {t.buyer.role || null}
          {" · "}
          {quantityText(t)}
        </>
      }
      actions={
        <>
          {back}
          {!mine && !cannotAnswer ? (
            <button className="btn m" type="button" onClick={() => setTab("apply")}>
              Participate
            </button>
          ) : null}
        </>
      }
    >
      <div className="card">
        <StageStrip tender={t} />
      </div>
      <Tabs
        style={{ marginTop: 18 }}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "req", label: "Technical requirements" },
          { id: "apply", label: mine ? "My proposal" : "Participate" },
          { id: "res", label: "Status and winner" },
        ]}
      />
      <div className="g g-73" style={{ alignItems: "start" }}>
        <div className="g">
          {tab === "req" ? (
            <>
              <div className="card tnreqh">
                <div className="eb">
                  <Category path={t.category} />
                </div>
              </div>
              <SpecCards spec={spec} />
              {files.length ? (
                <div className="card">
                  <h3 style={{ marginBottom: 8 }}>Files from the buyer</h3>
                  <FileList code={t.code} files={files} />
                </div>
              ) : null}
              <ConditionsCard tender={t} conditions={conditions} />
            </>
          ) : tab === "apply" ? (
            mine && (!editing || cannotAnswer) ? (
              <>
                <MyProposal data={data} mine={mine} act={act} onEdit={() => setEditing(true)} />
                <FilesCard
                  code={t.code}
                  title="Files of your proposal"
                  files={mine.files}
                  slots={PROPOSAL_SLOTS}
                  canChange={!cannotAnswer}
                  empty={cannotAnswer ? "No files were attached." : "No files yet. A PDF presentation and a sample photo help the buyer choose."}
                  onChanged={changed}
                />
              </>
            ) : cannotAnswer ? (
              <CannotAnswer data={data} />
            ) : (
              <ProposalForm key={mine?.id ?? "new"} data={data} mine={mine} onSent={changed} onDone={() => setEditing(false)} />
            )
          ) : (
            <>
              <div className="card">
                <h3 style={{ marginBottom: 10 }}>How the winner is chosen</h3>
                <div className="list">
                  {(
                    [
                      ["Proposals", "Buyer compares price, lead time and compliance with the TZ", `${t.proposals} received`],
                      ["Sample review", "Up to 5 factories are invited to send samples", t.shortlisted ? `${t.shortlisted} shortlisted` : "Not started"],
                      ["Decision", "Buyer picks one winner; others get the reason", t.stage === "awarded" ? "Done" : t.stage === "closed" ? "Tender closed" : "Not started"],
                    ] as const
                  ).map((r) => (
                    <div key={r[0]} className="li">
                      <div className="tx">
                        <b>{r[0]}</b>
                        <span>{r[1]}</span>
                      </div>
                      <i className="pill" style={{ fontStyle: "normal" }}>
                        {r[2]}
                      </i>
                    </div>
                  ))}
                </div>
              </div>
              {mine ? <MyProposal data={data} mine={mine} act={act} /> : null}
            </>
          )}
        </div>
        <aside className="g">
          <StatusSide data={data} />
        </aside>
      </div>
    </Page>
  );
}

/** Why the factory cannot send a proposal. */
function CannotAnswer({ data }: { data: TenderDetails }) {
  const { cannotAnswer, conditions } = data;
  return (
    <div className="card empty">
      {cannotAnswer === "certificate" ? (
        <>
          {`This tender asks for a valid ${conditions.certificate} certificate.`}
          <div className="sm mut" style={{ marginTop: 6 }}>
            Add it to your passport under Company &amp; verification: it counts once a moderator has approved it.
          </div>
        </>
      ) : cannotAnswer === "status" ? (
        "Your passport status does not allow answering tenders yet."
      ) : cannotAnswer === "buyer" ? (
        messageOf(new ApiError(409, "buyer_unavailable"))
      ) : (
        "Proposals are closed for this tender."
      )}
    </div>
  );
}

const FILE_INPUTS: [string, string, string][] = [
  ["presentation", "PDF presentation of the product", ".pdf"],
  ["photo", "Sample photo", "image/jpeg,image/png,image/webp"],
  ["certificates", "Certificates", FILE_RULES.documentAccept],
  ["costs", "Cost breakdown", ".pdf,.xlsx,.docx"],
];

/** The proposal form: a new proposal (with its files), or a change of the one sent. */
function ProposalForm({ data, mine, onSent, onDone }: { data: TenderDetails; mine: Proposal | null; onSent: (d: TenderDetails) => void; onDone: () => void }) {
  const { tender: t, spec } = data;
  const [f, setF] = useState({
    price: mine?.unitPrice ?? "",
    moq: mine?.moq ? String(mine.moq) : "",
    sampleLeadDays: mine ? (mine.sampleLeadDays ? String(mine.sampleLeadDays) : "") : "10",
    bulkLeadDays: mine ? String(mine.bulkLeadDays) : "",
    capacity: mine?.capacity ?? "",
    incoterms: mine?.incoterms || ((INCOTERMS as readonly string[]).includes(t.incoterms) ? t.incoterms : INCOTERMS[0]),
    payment: mine?.payment || ((PROPOSAL_PAYMENTS as readonly string[]).includes(t.payment.replace(/ /g, "")) ? t.payment.replace(/ /g, "") : PROPOSAL_PAYMENTS[0]),
    validUntil: mine?.validUntil ?? "",
  });
  const [meets, setMeets] = useState<boolean[]>(() => spec.sections.map((_, i) => mine?.compliance[i] ?? true));
  const [comment, setComment] = useState(mine?.comment ?? "");
  const [picked, setPicked] = useState<Record<string, File | null>>({});
  const [bad, setBad] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const upd = (k: keyof typeof f, v: string) => {
    setF((p) => ({ ...p, [k]: v }));
    setBad((b) => b.filter((id) => id !== k));
  };

  const send = async () => {
    if (progress) return;
    const miss = [!toPrice(f.price) && "price", !f.bulkLeadDays.trim() && "bulkLeadDays"].filter((x): x is string => Boolean(x));
    setBad(miss);
    if (miss.length) return setError("Fill in price and lead time");
    const chosen = Object.entries(picked).filter((x): x is [string, File] => x[1] !== null);
    if (chosen.some(([, file]) => file.size > FILE_RULES.maxBytes)) return setError(messageOf(new ApiError(413, "file_too_large")));
    setError("");
    setProgress("Sending…");
    const body: NewProposal & { action: string } = { action: "propose", ...f, compliance: meets, comment };
    const base = `/api/tenders/${encodeURIComponent(t.code)}`;
    let last: TenderDetails;
    try {
      last = await api<TenderDetails>(base, { body });
    } catch (e) {
      const field = e instanceof ApiError && e.code === "invalid_field" && typeof e.info.field === "string" ? e.info.field : "";
      setError(field ? `Check the field: ${field}` : messageOf(e));
      return setProgress("");
    }
    // The proposal is sent; its files follow one by one, so a file that fails does not lose it.
    let failed = 0;
    for (const [i, [slot, file]] of chosen.entries()) {
      setProgress(`Uploading ${i + 1} of ${chosen.length}…`);
      const form = new FormData();
      form.append("file", file);
      form.append("slot", slot);
      try {
        last = await api<TenderDetails>(`${base}/files`, { form });
      } catch {
        failed++;
      }
    }
    setProgress("");
    onSent(last);
    onDone();
    toast(failed ? "Proposal sent, but some files could not be attached. Add them under My proposal." : mine ? "Proposal updated" : "Proposal sent. The buyer sees it after the deadline.");
  };

  const input = (k: keyof typeof f, label: string, type = "text", placeholder?: string) => (
    <div className="fld">
      <label htmlFor={"tp-" + k}>{label}</label>
      <input className={cx("in", bad.includes(k) && "bad")} id={"tp-" + k} type={type} placeholder={placeholder} value={f[k]} maxLength={80} onChange={(e) => upd(k, e.target.value)} />
    </div>
  );

  return (
    <>
      <div className="card">
        <div className="ch">
          <div>
            <h3>{mine ? "Change your proposal" : "Participate in the tender"}</h3>
            <p className="sm mut" style={{ marginTop: 4 }}>
              {`Fields marked * are required. You can edit the proposal until ${deadlineText(t.deadlineAt)}, Tashkent time.`}
            </p>
          </div>
          <Pill tone="ok">Free for factories</Pill>
        </div>
        <div className="form" style={{ marginTop: 14 }}>
          {input("price", "Unit price, USD *", "text", "2.84")}
          {input("moq", "MOQ, pcs", "number")}
          {input("sampleLeadDays", "Sample lead time, days", "number")}
          {input("bulkLeadDays", "Bulk production lead time, days *", "number")}
          {input("capacity", "Monthly capacity for this order")}
          <div className="fld">
            <label htmlFor="tp-inco">Incoterms</label>
            <Select id="tp-inco" value={f.incoterms} onChange={(v) => upd("incoterms", v)} options={[...INCOTERMS]} />
          </div>
          <div className="fld">
            <label htmlFor="tp-pay">Payment terms</label>
            <Select id="tp-pay" value={f.payment} onChange={(v) => upd("payment", v)} options={[...PROPOSAL_PAYMENTS]} />
          </div>
          {input("validUntil", "Offer valid until", "date")}
        </div>
      </div>
      <div className="card">
        <h3>Compliance with the technical requirements</h3>
        <p className="sm mut" style={{ margin: "4px 0 12px" }}>
          Untick a section if you can’t meet it fully and explain in the comment.
        </p>
        <div className="tncomp">
          {spec.sections.map((s, i) => (
            <label key={i}>
              <input type="checkbox" checked={meets[i] ?? true} onChange={(e) => setMeets((m) => m.map((x, j) => (j === i ? e.target.checked : x)))} />
              <span className="num">{pad2(i + 1)}</span>
              <b>{s.name}</b>
            </label>
          ))}
        </div>
        <div className="fld" style={{ marginTop: 12 }}>
          <label htmlFor="tp-com">Comment for the buyer</label>
          <textarea className="in" id="tp-com" rows={3} maxLength={1000} placeholder="Deviations, alternatives, questions" value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
      </div>
      <div className="card">
        {mine ? null : (
          <>
            <h3 style={{ marginBottom: 12 }}>Files</h3>
            <div className="form">
              {FILE_INPUTS.map(([slot, label, accept]) => (
                <div key={slot} className="fld">
                  <label htmlFor={"tp-f-" + slot}>{label}</label>
                  <input className="in" type="file" id={"tp-f-" + slot} accept={accept} onChange={(e) => setPicked((p) => ({ ...p, [slot]: e.target.files?.[0] ?? null }))} />
                </div>
              ))}
            </div>
            <p className="sm mut" style={{ marginTop: 8 }}>
              A PDF presentation and a sample photo help the buyer choose. Up to 10 MB each; you can add and replace files until the deadline.
            </p>
          </>
        )}
        <FormError text={error} />
        <div className="acts" style={{ marginTop: 16 }}>
          {mine ? (
            <button className="btn" type="button" disabled={Boolean(progress)} onClick={onDone}>
              Cancel
            </button>
          ) : null}
          <button className="btn m" type="button" disabled={Boolean(progress)} onClick={send}>
            <Icon name="send" /> {progress || (mine ? "Save changes" : "Send proposal")}
          </button>
        </div>
      </div>
    </>
  );
}

/** The factory's own proposal: where it stands, what it says, and what can still be done with it. */
function MyProposal({ data, mine, act, onEdit }: { data: TenderDetails; mine: Proposal; act: (body: Record<string, unknown>) => Promise<string>; onEdit?: () => void }) {
  const { tender: t, spec, cannotAnswer } = data;
  const [busy, setBusy] = useState(false);
  const [name, tone, step] = myStanding(mine, t.stage);
  const withdraw = async () => {
    if (busy) return;
    setBusy(true);
    toast((await act({ action: "withdraw" })) || "Proposal withdrawn");
    setBusy(false);
  };
  const invited = mine.status === "shortlisted" && t.stage === "review";
  // One of the usual reasons is translated; the buyer's own words are shown as written.
  const usual = mine.rejectReason === OTHER_CHOSEN || (REJECT_REASONS as readonly string[]).includes(mine.rejectReason);

  return (
    <div className="card">
      {/* No heading: the tab above already says "My proposal". */}
      <div className="ch">
        <Pill tone={tone}>{name}</Pill>
      </div>
      <Steps items={MY_STEPS} current={step} />
      {mine.status === "rejected" ? (
        <div className="note" style={{ marginTop: 12 }}>
          {"Not selected. Reason from the buyer: "}
          {usual ? mine.rejectReason : <bdi data-noi18n>{mine.rejectReason}</bdi>}
        </div>
      ) : null}
      {invited ? (
        <div className="note i" style={{ marginTop: 12 }}>
          <b>{mine.sampleSentAt ? "You said the sample is on its way" : "The buyer asks you for a sample"}</b>
          <div>{mine.sampleSentAt ? "The buyer decides after reviewing the samples." : "Send it as the tender conditions say, then mark it as sent here."}</div>
        </div>
      ) : null}
      <div style={{ marginTop: 16 }}>
        <ProposalBody code={t.code} p={{ ...mine, files: onEdit ? [] : mine.files }} spec={spec} />
      </div>
      {onEdit && (!cannotAnswer || (invited && !mine.sampleSentAt)) ? (
        <div className="acts" style={{ marginTop: 14 }}>
          {!cannotAnswer ? (
            <>
              <button className="btn m" type="button" onClick={onEdit}>
                Change proposal
              </button>
              <button className="btn" type="button" disabled={busy} onClick={withdraw}>
                Withdraw
              </button>
            </>
          ) : null}
          {invited && !mine.sampleSentAt ? (
            <button className="btn m" type="button" onClick={() => openModal(<SampleSentDialog act={act} />)}>
              Mark sample as sent
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** The factory says its sample is on its way, with a note for the buyer. */
function SampleSentDialog({ act }: { act: (body: Record<string, unknown>) => Promise<string> }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (busy) return;
    setBusy(true);
    const problem = await act({ action: "sample_sent", note });
    if (problem) {
      setError(problem);
      return setBusy(false);
    }
    closeModal();
    toast("Sample marked as sent");
  };
  return (
    <ModalFrame
      title="Mark sample as sent"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" disabled={busy} onClick={send}>
            Mark as sent
          </button>
        </>
      }
    >
      <div className="fld">
        <label htmlFor="ss-n">Note for the buyer</label>
        <input className="in" id="ss-n" maxLength={200} placeholder="Courier and tracking number" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}

/** The status card: the stage, the countdown to the deadline, the outcome and how many answered. */
function StatusSide({ data }: { data: TenderDetails }) {
  const { tender: t, mine } = data;
  const collecting = t.stage === "collecting";
  const { days, hours } = timeLeft(t.deadlineAt);
  const won = mine?.status === "won";
  return (
    <div className="card tnside">
      <div className="eb">Status</div>
      <div style={{ margin: "6px 0 14px" }}>
        <Pill tone={STAGE[t.stage][1]}>{collecting ? "Open for proposals" : STAGE[t.stage][0]}</Pill>
      </div>
      <div className="eb">{collecting ? "Proposals close in" : "Proposals closed"}</div>
      {collecting ? (
        <div className="evcount" style={{ margin: "8px 0 4px" }}>
          <div>
            <b className="num">{pad2(days)}</b>
            <span>days</span>
          </div>
          <div>
            <b className="num">{pad2(hours)}</b>
            <span>hours</span>
          </div>
        </div>
      ) : null}
      <p className="sm mut">{`${deadlineText(t.deadlineAt)}, Tashkent time`}</p>
      <div className="eb" style={{ marginTop: 14 }}>
        Winner
      </div>
      {t.stage === "awarded" ? (
        <div className={cx("tnwin", won && "me")}>
          <Icon name="star" />
          <div>
            <b>{won ? "Your company" : "Another factory"}</b>
            <span className="sm mut">{won ? `${priceText(mine.unitPrice)} / pc · chosen ${day(t.awardedAt)}` : `chosen ${day(t.awardedAt)}`}</span>
            {won ? (
              <div style={{ marginTop: 8 }}>
                <OrderLink tender={t.code} order={data.order} className="btn m s" />
              </div>
            ) : null}
          </div>
        </div>
      ) : t.stage === "closed" ? (
        <p className="mut sm">{t.closedBy === "staff" ? "B2Tex closed this tender without a winner." : "The buyer closed this tender without a winner."}</p>
      ) : (
        <p className="mut sm">Not chosen yet. The buyer picks the winner after reviewing samples.</p>
      )}
      <div className="dstats" style={{ marginTop: 16 }}>
        <div>
          <span>Proposals</span>
          <b className="num">{t.proposals}</b>
        </div>
        <div>
          <span>Shortlisted</span>
          <b className="num">{t.shortlisted}</b>
        </div>
      </div>
    </div>
  );
}
