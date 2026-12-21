"use client";
/**
 * Maker → Audit (/maker/audit): the factory's side of the B2Tex audit.
 *
 * It shows the factory's verification or audit request with its stages, the
 * trust rating by block, and every indicator of the audit standard with the
 * value the factory sent, the value B2Tex confirmed and the status of the
 * check. A value that is not confirmed yet can be sent again, with evidence.
 *
 * Data: GET /api/audit; a value is sent with POST /api/audit (a form with an
 * optional file).
 */
import { useState } from "react";
import Link from "next/link";
import { CONF, auditScores, checkStage, isApproved, type AuditIndicator, type AuditValue } from "@/data/audit";
import { STAGES, STAGE_LABEL, type MakerAudit as MakerAuditData, type VerificationRequest } from "@/data/backend";
import { FILE_RULES, fileUrl, type CompanyFile } from "@/data/passport";
import { ApiError, api, messageOf, useApi } from "@/core/api";
import { closeModal, openModal, toast, useTab } from "@/core/store/ui";
import { Icon, Kpi, LoadError, Loading, ModalFrame, Page, Pill, SimpleTable } from "@/ui";
import { cx } from "@/lib/format";
import { StatusPill } from "./AuditTables";
import { FormError, REQUEST_STATUS, askName, day, typed } from "./real";

type Filter = "all" | "ok" | "wait" | "bad" | "empty";

export default function MakerAudit() {
  const { data, error, reload, setData } = useApi<MakerAuditData>("/api/audit");
  const [flt, setFlt] = useTab("audf", "all", ["all", "ok", "wait", "bad", "empty"]);

  if (!data)
    return (
      <Page live title="Audit">
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const { audit, request } = data;
  const scores = auditScores(audit);
  const { counts } = scores;
  const value = (n: AuditIndicator): AuditValue | undefined => audit.values[n.id];
  const group = (v: AuditValue | undefined): Filter => (!v ? "empty" : isApproved(v.status) ? "ok" : v.status === "declared" ? "wait" : "bad");
  const show = (n: AuditIndicator) => flt === "all" || group(value(n)) === flt;
  const send = (n: AuditIndicator) => openModal(<EvidenceDialog indicator={n} value={value(n)} file={data.files.find((f) => f.id === value(n)?.evidenceFileId)} onSent={setData} />);

  return (
    <Page live title="Audit" sub="Your audit request with every field you sent, the value B2Tex approved and the status of each check.">
      {request ? (
        <RequestCard request={request} company={data.company.name} />
      ) : (
        <div className="note i">
          <Icon name="shield" />{" "}
          {data.canApplyFor.length ? (
            <>
              You have not applied yet. Fill in the fields below, then apply for verification or audit on <Link href="/maker/profile#verification">Company &amp; verification</Link>.
            </>
          ) : (
            "There is no audit request for your company."
          )}
        </div>
      )}
      <div className="g g4" style={{ margin: "16px 0" }}>
        <Kpi label="Fields" value={counts.total} delta={`${audit.blocks.length} blocks`} />
        <Kpi label="Approved" value={counts.approved} delta="Documented or confirmed" />
        <Kpi label="Waiting for check" value={counts.waiting} delta="Declared by you" />
        <Kpi label="Returned to you" value={counts.returned} delta="Need new evidence" />
      </div>
      <div className="card">
        <div className="ch">
          <h3>Trust rating by block</h3>
          <b className="num">{`${scores.total} / 100`}</b>
        </div>
        <div className="dstats" style={{ marginTop: 12 }}>
          {audit.blocks.map((b) => (
            <div key={b.id}>
              <span>{b.name}</span>
              <b className="num">{`${scores.blocks[b.id].score} / 100`}</b>
            </div>
          ))}
        </div>
      </div>
      <div className="chips" style={{ margin: "16px 0" }}>
        {(
          [
            ["all", "All fields", counts.total],
            ["ok", "Approved", counts.approved],
            ["wait", "Waiting for check", counts.waiting],
            ["bad", "Returned to you", counts.returned],
            ["empty", "Not filled in", counts.empty],
          ] as [Filter, string, number][]
        ).map(([k, label, c]) => (
          <button key={k} type="button" className={cx("chip", flt === k && "on")} onClick={() => setFlt(k)}>
            {label} <span className="num">{c}</span>
          </button>
        ))}
      </div>
      {audit.blocks.map((b) => {
        const rows = b.indicators.filter(show);
        if (!rows.length) return null;
        return (
          <div key={b.id} className="card" style={{ marginBottom: 14 }}>
            <div className="ch">
              <h3>{b.name}</h3>
              <span className="sm mut">{b.question}</span>
            </div>
            <SimpleTable<AuditIndicator>
              rows={rows}
              cols={[
                {
                  label: "Field",
                  render: (n) => (
                    <>
                      <b>{n.name}</b>
                      <div className="sm mut">{`${n.section ? `Section ${n.section} · ` : ""}${n.method}`}</div>
                    </>
                  ),
                },
                { label: "Your value", render: (n) => typed(value(n)?.declared) },
                { label: "Approved value", render: (n) => (value(n)?.confirmed ? <b>{typed(value(n)?.confirmed)}</b> : <span className="mut">—</span>) },
                {
                  label: "Status",
                  render: (n) => {
                    const v = value(n);
                    return (
                      <>
                        <StatusPill value={v} />
                        {v?.status === "not_confirmed" && v.auditorComment ? (
                          <div className="sm" style={{ marginTop: 4, color: "var(--red)" }}>
                            <bdi data-noi18n>{v.auditorComment}</bdi>
                          </div>
                        ) : null}
                      </>
                    );
                  },
                },
                {
                  label: "Checked at stage",
                  render: (n) => {
                    const s = checkStage(value(n)?.status);
                    return (
                      <>
                        {s[0]}
                        <div className="sm mut">{s[1]}</div>
                      </>
                    );
                  },
                },
                {
                  label: "",
                  className: "r",
                  render: (n) => {
                    const v = value(n);
                    return isApproved(v?.status) ? null : (
                      <button type="button" className={cx("btn s", !v && "m")} onClick={() => send(n)}>
                        {!v ? "Fill in" : v.status === "not_confirmed" ? "Send evidence" : "Update"}
                      </button>
                    );
                  },
                },
              ]}
            />
          </div>
        );
      })}
      {request?.events?.length ? (
        <div className="card">
          <h3 style={{ marginBottom: 10 }}>Request history</h3>
          <div className="list">
            {[...request.events].reverse().map((e) => (
              <div key={e.id} className="li">
                <div className="tx">
                  <b>{e.stage === "decision" ? (request.status === "rejected" ? "Request rejected" : "Request approved") : STAGE_LABEL[e.stage]}</b>
                  {e.note ? (
                    <div className="sm">
                      <bdi data-noi18n>{e.note}</bdi>
                    </div>
                  ) : null}
                  <span>
                    <bdi data-noi18n>{e.actor}</bdi>
                    {" · "}
                    <span className="num">{day(e.at)}</span>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </Page>
  );
}

/** The request with its five stages; the people and dates come from its history. */
function RequestCard({ request: r, company }: { request: VerificationRequest; company: string }) {
  const open = r.status === "new" || r.status === "called";
  const current = STAGES.indexOf(r.stage);
  // The latest move to each stage.
  const at = (stage: string) => [...(r.events ?? [])].reverse().find((e) => e.stage === stage);
  return (
    <div className="card audh">
      <div className="ch">
        <div>
          <div className="eb">{r.ask === "audit" ? "Audit request · emerald passport" : "Verification request · turquoise passport"}</div>
          <h2 data-noi18n>{r.code}</h2>
          <p className="sm mut">
            <bdi data-noi18n>{company}</bdi>
            {" · "}
            {`sent ${day(at("sent")?.at ?? r.createdAt)}`}
          </p>
        </div>
        <Pill tone={open ? "wa" : REQUEST_STATUS[r.status][1]}>{open ? STAGE_LABEL[r.stage] : REQUEST_STATUS[r.status][0]}</Pill>
      </div>
      <ol className="audsteps">
        {STAGES.map((s, i) => {
          const e = at(s);
          // An open request has passed every stage before the current one. A decided
          // request ticks only the stages it went through: a skipped site visit stays plain.
          const done = open ? i < current : Boolean(e) || s === "sent" || s === "decision";
          return (
            <li key={s} className={done ? "d" : i === current ? "c" : undefined}>
              <i>{done ? <Icon name="check" /> : i + 1}</i>
              <b>{STAGE_LABEL[s]}</b>
              <span>{e ? day(e.at) : "—"}</span>
              <small>{e ? <bdi data-noi18n>{e.actor}</bdi> : null}</small>
            </li>
          );
        })}
      </ol>
      {r.status === "rejected" && r.decisionComment ? (
        <div className="note" style={{ marginTop: 14 }}>
          <b>{`${askName(r)} request ${r.code} was not accepted · ${day(r.decidedAt)}`}</b>
          <div>
            <bdi data-noi18n>{r.decisionComment}</bdi>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Sends a value for one indicator, with an optional evidence file and a note for the auditor. */
function EvidenceDialog({ indicator, value, file, onSent }: { indicator: AuditIndicator; value: AuditValue | undefined; file: CompanyFile | undefined; onSent: (d: MakerAuditData) => void }) {
  const [val, setVal] = useState(value?.declared ?? "");
  const [comment, setComment] = useState("");
  const [picked, setPicked] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (busy) return;
    if (!val.trim()) return setError(messageOf(new ApiError(400, "value_required")));
    if (picked && picked.size > FILE_RULES.maxBytes) return setError(messageOf(new ApiError(413, "file_too_large")));
    const form = new FormData();
    form.append("indicator", indicator.id);
    form.append("value", val.trim());
    form.append("comment", comment.trim());
    if (picked) form.append("file", picked);
    setBusy(true);
    setError("");
    try {
      onSent(await api<MakerAuditData>("/api/audit", { form }));
      closeModal();
      toast("Sent. The auditor checks it at the scoring stage.");
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title={indicator.name}
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button type="button" className="btn m" disabled={busy} onClick={save}>
            {busy ? "Sending…" : "Send for check"}
          </button>
        </>
      }
    >
      {indicator.evidence ? (
        <p className="sm mut" style={{ marginBottom: 12 }}>
          {indicator.evidence}
        </p>
      ) : null}
      {value?.status === "not_confirmed" ? (
        <div className="note" style={{ marginBottom: 12 }}>
          <b>{CONF.not_confirmed.label}</b>
          {value.auditorComment ? (
            <div>
              <bdi data-noi18n>{value.auditorComment}</bdi>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="form">
        <div className="fld">
          <label htmlFor="au-v">
            Your value <em>*</em>
          </label>
          <input className="in" id="au-v" type="text" maxLength={200} value={val} onChange={(e) => setVal(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="au-f">Evidence file</label>
          <input className="in" id="au-f" type="file" accept={FILE_RULES.documentAccept} onChange={(e) => setPicked(e.target.files?.[0] ?? null)} />
          {file ? (
            <div className="sm mut">
              <a href={fileUrl(file)} target="_blank" rel="noopener noreferrer">
                Evidence sent earlier
              </a>
            </div>
          ) : null}
        </div>
        <div className="fld w">
          <label htmlFor="au-c">Comment for the auditor</label>
          <textarea className="in" id="au-c" rows={2} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}
