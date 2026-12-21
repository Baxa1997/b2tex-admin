"use client";
/**
 * A company against the B2Tex audit standard: the trust rating by block and,
 * for every indicator, what the factory declared, what B2Tex confirmed and the
 * confirmation status. An auditor (mode "admin") records each check here; the
 * factory sees the same tables read-only and sends values from /maker/audit.
 * A buyer (mode "buyer") sees the confirmed values and statuses only: the
 * server does not send it what the factory merely declared.
 */
import { useState } from "react";
import Link from "next/link";
import { CONF, CONF_STATUSES, auditScores, ratingOf, type Audit, type AuditIndicator, type AuditValue, type ConfStatus } from "@/data/audit";
import { fileUrl, type CompanyFile } from "@/data/passport";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { Icon, ModalFrame, Pill, Select, SimpleTable } from "@/ui";
import { FormError, day, typed } from "./real";

/** Records an auditor's check. Resolves to "" on success, or to the text of the error. */
export type CheckValue = (input: { indicator: string; declared: string; confirmed: string; status: ConfStatus; comment: string }) => Promise<string>;

/** The status of an indicator, or "Not filled in" when the factory has sent nothing. */
export const StatusPill = ({ value }: { value: AuditValue | undefined }) => (value ? <Pill tone={CONF[value.status].tone}>{CONF[value.status].label}</Pill> : <Pill tone="nt">Not filled in</Pill>);

/** "78 / 100", or a dash while nothing is filled in. */
export const ratingText = (audit: Audit) => {
  const rating = ratingOf(audit);
  return rating == null ? "—" : `${rating} / 100`;
};

export function AuditTables({ audit, mode, files = [], onCheck }: { audit: Audit; mode: "maker" | "admin" | "buyer"; files?: CompanyFile[]; onCheck?: CheckValue }) {
  const scores = auditScores(audit);
  const evidence = (v: AuditValue | undefined) => files.find((f) => f.id === v?.evidenceFileId);
  return (
    <>
      <div className="card">
        <div className="ch" style={{ alignItems: "flex-start" }}>
          {/* The text takes the free width, so the button sits on the right; on a phone it drops below. */}
          <div style={{ flex: "1 1 260px", minWidth: 0 }}>
            <h3>Trust rating by block</h3>
            <p className="sm mut" style={{ marginTop: 4 }}>
              The rating shows how good the factory is and how well the information is confirmed. The passport shows confirmed values, not declared ones.
            </p>
          </div>
          {mode === "admin" ? (
            <Link className="btn s" style={{ flexShrink: 0 }} href="/admin/settings/astd">
              <Icon name="settings" /> Standard
            </Link>
          ) : mode === "maker" ? (
            <Link className="btn s" style={{ flexShrink: 0 }} href="/maker/audit">
              <Icon name="shield" /> My audit request
            </Link>
          ) : null}
        </div>
        {audit.blocks.length ? (
          <div className="dstats" style={{ marginTop: 12, gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
            {audit.blocks.map((b) => (
              <div key={b.id}>
                <span>{b.name}</span>
                <b className="num">{`${scores.blocks[b.id].score} / 100`}</b>
                {scores.blocks[b.id].worst ? <Pill tone={CONF[scores.blocks[b.id].worst!].tone}>{CONF[scores.blocks[b.id].worst!].label}</Pill> : <Pill tone="nt">Not filled in</Pill>}
              </div>
            ))}
          </div>
        ) : (
          <div className="empty">The audit standard has no blocks yet.</div>
        )}
      </div>
      {audit.blocks.map((b) => (
        <div key={b.id} className="card">
          <div className="ch">
            <h3>
              {b.name} {b.evidence ? <span className="sm mut">{`· ${b.evidence}`}</span> : null}
            </h3>
            <b className="num">{`${scores.blocks[b.id].score} / 100`}</b>
          </div>
          <SimpleTable<AuditIndicator>
            rows={b.indicators}
            empty={mode === "admin" ? "No indicators in this block. Add them in Settings · Audit standard." : "No indicators in this block."}
            cols={[
              {
                label: "Indicator",
                render: (n) => (
                  <>
                    <b>{n.name}</b>
                    <div className="sm mut">{n.method}</div>
                  </>
                ),
              },
              ...(mode === "buyer" ? [] : [{ label: "Declared", render: (n: AuditIndicator) => typed(audit.values[n.id]?.declared) }]),
              { label: "Confirmed value", render: (n) => <b>{typed(audit.values[n.id]?.confirmed)}</b> },
              {
                label: "Status",
                render: (n) => {
                  const v = audit.values[n.id];
                  const file = evidence(v);
                  return (
                    <>
                      <StatusPill value={v} />
                      {mode === "admin" && file ? (
                        <div className="sm" style={{ marginTop: 4 }}>
                          <a href={fileUrl(file)} target="_blank" rel="noopener noreferrer">
                            Evidence file
                          </a>
                        </div>
                      ) : null}
                    </>
                  );
                },
              },
              ...(onCheck
                ? [
                    {
                      label: "",
                      className: "r",
                      render: (n: AuditIndicator) => (
                        <button type="button" className="btn s" onClick={() => openModal(<CheckDialog indicator={n} value={audit.values[n.id]} file={evidence(audit.values[n.id])} onCheck={onCheck} />)}>
                          Edit
                        </button>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </div>
      ))}
    </>
  );
}

/** The auditor's form for one indicator. */
function CheckDialog({ indicator, value, file, onCheck }: { indicator: AuditIndicator; value: AuditValue | undefined; file: CompanyFile | undefined; onCheck: CheckValue }) {
  const [declared, setDeclared] = useState(value?.declared ?? "");
  const [confirmed, setConfirmed] = useState(value?.confirmed ?? "");
  const [status, setStatus] = useState<string>(value?.status ?? "declared");
  const [comment, setComment] = useState(value?.auditorComment ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    const problem = await onCheck({ indicator: indicator.id, declared, confirmed, status: status as ConfStatus, comment });
    if (problem) {
      setError(problem);
      return setBusy(false);
    }
    closeModal();
    toast("Saved");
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
            Save
          </button>
        </>
      }
    >
      {indicator.evidence ? (
        <p className="sm mut" style={{ marginBottom: 12 }}>
          {indicator.evidence}
        </p>
      ) : null}
      {value?.factoryComment || file ? (
        <div className="note i" style={{ marginBottom: 12 }}>
          {value?.factoryComment ? (
            <div>
              <b>The factory wrote: </b>
              <bdi data-noi18n>{value.factoryComment}</bdi>
            </div>
          ) : null}
          {file ? (
            <div>
              <a href={fileUrl(file)} target="_blank" rel="noopener noreferrer">
                Evidence file
              </a>{" "}
              <span className="sm">{`· sent ${day(file.createdAt)}`}</span>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="form">
        <div className="fld">
          <label htmlFor="av-d">What the factory declared</label>
          <input className="in" id="av-d" maxLength={200} value={declared} onChange={(e) => setDeclared(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="av-c">Confirmed value</label>
          <input className="in" id="av-c" maxLength={200} value={confirmed} onChange={(e) => setConfirmed(e.target.value)} />
        </div>
        <div className="fld w">
          <label htmlFor="av-s">Confirmation status</label>
          <Select id="av-s" value={status} onChange={setStatus} options={CONF_STATUSES.map((s): [string, string] => [s, CONF[s].label])} />
        </div>
        <div className="fld w">
          <label htmlFor="av-n">Comment for the factory</label>
          <textarea className="in" id="av-n" rows={2} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Shown when the value is not confirmed" />
        </div>
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}
