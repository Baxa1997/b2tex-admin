"use client";
/**
 * One stage of a lot: its status and confirmation level, what the asker can do
 * on it, who entered and confirmed the report, the report itself, a
 * discrepancy if the buyer raised one, and the stage's photos and documents.
 *
 * The factory fills in and closes the stage the lot is at. The buyer approves
 * a confirmed report or says what does not match. B2Tex staff verify on site,
 * write to both sides on a discrepancy and can settle it.
 */
import { useRef, useState, type ReactNode } from "react";
import { CUTTING, ORDER_RULES, STAGES, STAGE_COUNT, STAGE_DOCS, TRAIL_TEXT, orderFileUrl, type Lot, type LotDetails, type Order, type OrderFile, type StageReport } from "@/data/orders";
import { FILE_RULES, fileSize } from "@/data/passport";
import type { Role } from "@/data/types";
import { ApiError, api, messageOf } from "@/core/api";
import { toast } from "@/core/store/ui";
import { fd } from "@/lib/format";
import { Icon, Pill } from "@/ui";
import { deadlineText } from "@/modules/tenders/Brief";
import { openAnswer, openDiscrepancy, openMediate, openReport, openSettle, type Act } from "./dialogs";
import { Cutting, ReportFields } from "./StageBody";
import { LvlBadge } from "./visuals";

const TRAIL_DOT = { entered: "e", confirmed: "c", approved: "b", verified: "v" } as const;

export function StagePanel({ role, order, lot, report: r, act, onChanged }: { role: Role; order: Order; lot: Lot; report: StageReport; act: Act; onChanged: (d: LotDetails) => void }) {
  const i = r.stage;
  const [busy, setBusy] = useState(false);
  const [form, name] = STAGE_DOCS[i];
  const live = order.status !== "cancelled";
  const maker = role === "maker" && live;
  const cutting = i === CUTTING;
  const dispute = r.discrepancy;
  const disputed = Boolean(dispute) && !dispute!.resolvedAt;

  const run = async (body: Record<string, unknown>, done: string) => {
    if (busy) return;
    setBusy(true);
    toast((await act(body)) || done);
    setBusy(false);
  };

  const head = (
    <div className="ch">
      <div>
        <div className="eb">{`Stage ${i + 1} of ${STAGE_COUNT} · ${form}`}</div>
        <h2 style={{ marginTop: 4 }}>{STAGES[i]}</h2>
        <p className="sm mut">
          {name}
          {" · "}
          {`plan ${fd(lot.plan[i])}`}
          {lot.fact[i] ? " · " : null}
          {lot.fact[i] ? `closed ${fd(lot.fact[i])}` : null}
        </p>
      </div>
      <div className="acts">
        {r.status === "ok" ? <Pill tone="ok">Report confirmed</Pill> : r.status === "progress" ? <Pill tone="wa">In progress</Pill> : <Pill tone="nt">Not started</Pill>}
        {r.status === "ok" ? <LvlBadge n={r.level} /> : null}
        {disputed ? <Pill tone="no">Discrepancy raised</Pill> : null}
      </div>
    </div>
  );

  if (r.status === "locked")
    return (
      <div className="card">
        {head}
        <div className="otlock">
          <Icon name="lock" />
          <div>
            <b>{`Opens after ${STAGES[i - 1] ?? ""}`}</b>
            <span>
              {`Planned end: ${fd(lot.plan[i])}`}
              {". "}
              {"The factory fills in this report when the stage opens."}
            </span>
          </div>
        </div>
      </div>
    );
  if (r.hidden)
    return (
      <div className="card">
        {head}
        <div className="otlock">
          <Icon name="clock" />
          <div>
            <b>The factory is filling in this report</b>
            <span>You will read it as soon as the factory confirms it and closes the stage.</span>
          </div>
        </div>
        {cutting ? (
          <div className="otsec">
            <h4 className="oth" style={{ marginTop: 0 }}>
              Confirmed lays so far
            </h4>
            <Cutting lot={lot} report={r} buyer />
          </div>
        ) : null}
      </div>
    );

  const current = r.status === "progress";
  let acts: ReactNode = null;
  if (maker && current)
    acts = (
      <>
        {cutting ? null : (
          <button type="button" className="btn s" onClick={() => openReport(i, r, act)}>
            <Icon name="edit" /> Update report
          </button>
        )}
        <button type="button" className="btn m s" disabled={busy} onClick={() => run({ action: "close", stage: i }, "Stage closed · the buyer can read the report")}>
          <Icon name="check2" /> {cutting ? "Close cutting stage" : "Confirm and close stage"}
        </button>
      </>
    );
  else if (role === "buyer" && live && r.status === "ok")
    acts = (
      <>
        {r.level === 1 || disputed ? (
          <button type="button" className="btn m s" disabled={busy} onClick={() => run({ action: "approve", stage: i }, disputed && r.level > 1 ? "Discrepancy settled" : "Report approved")}>
            <Icon name="check2" /> {disputed && r.level > 1 ? "Mark as settled" : "Approve report"}
          </button>
        ) : null}
        <button type="button" className="btn r s" onClick={() => openDiscrepancy(i, act)}>
          {disputed ? "Change the discrepancy" : "Raise discrepancy"}
        </button>
      </>
    );
  else if (role === "admin" && live && r.status === "ok" && r.level < 3)
    acts = (
      <button type="button" className="btn m s" disabled={busy} onClick={() => run({ action: "verify", stage: i }, "Marked as verified on site")}>
        <Icon name="shield" /> Verify on site
      </button>
    );
  else if (role === "admin" && current) acts = <span className="sm mut">The buyer does not see this report until the factory confirms it.</span>;

  return (
    <div className="card">
      {head}
      {acts ? (
        <div className="acts" style={{ margin: "4px 0 14px" }}>
          {acts}
        </div>
      ) : null}
      {dispute ? (
        <div className={disputed ? "note" : "note i"} style={{ marginBottom: 14 }}>
          <b>{disputed ? "Discrepancy raised by the buyer" : dispute.resolvedBy === "staff" ? "Discrepancy settled by B2Tex" : "Discrepancy settled"}</b>
          <div style={{ marginTop: 4, whiteSpace: "pre-wrap" }}>
            <bdi data-noi18n>{dispute.text}</bdi>
          </div>
          <div className="sm" style={{ marginTop: 4, opacity: 0.8 }}>
            <bdi data-noi18n>{dispute.by}</bdi>
            {" · "}
            {deadlineText(dispute.at)}
          </div>
          {dispute.answer ? (
            <div style={{ marginTop: 10 }}>
              <b>The factory’s answer</b>
              <div style={{ marginTop: 4, whiteSpace: "pre-wrap" }}>
                <bdi data-noi18n>{dispute.answer}</bdi>
              </div>
              <div className="sm" style={{ marginTop: 4, opacity: 0.8 }}>
                <bdi data-noi18n>{dispute.answeredBy}</bdi>
                {" · "}
                {deadlineText(dispute.answeredAt)}
              </div>
            </div>
          ) : null}
          {dispute.staffNote ? (
            <div style={{ marginTop: 10 }}>
              <b>{dispute.resolvedBy === "staff" ? "B2Tex’s decision" : "B2Tex’s note to both sides"}</b>
              <div style={{ marginTop: 4, whiteSpace: "pre-wrap" }}>
                <bdi data-noi18n>{dispute.staffNote}</bdi>
              </div>
              <div className="sm" style={{ marginTop: 4, opacity: 0.8 }}>
                <bdi data-noi18n>{dispute.staffBy}</bdi>
                {" · "}
                {deadlineText(dispute.staffAt)}
              </div>
            </div>
          ) : disputed && role !== "admin" ? (
            <div className="sm" style={{ marginTop: 10, opacity: 0.8 }}>
              B2Tex sees this discrepancy and will contact both sides.
            </div>
          ) : null}
          {maker && disputed ? (
            <div className="acts" style={{ marginTop: 10 }}>
              <button type="button" className="btn s" onClick={() => openAnswer(i, act)}>
                {dispute.answer ? "Change the answer" : "Answer"}
              </button>
            </div>
          ) : null}
          {role === "admin" && live && disputed ? (
            <div className="acts" style={{ marginTop: 10 }}>
              <button type="button" className="btn s" onClick={() => openMediate(i, act, dispute.staffNote)}>
                {dispute.staffNote ? "Change the note" : "Write to both sides"}
              </button>
              <button type="button" className="btn m s" onClick={() => openSettle(i, act, dispute.staffNote)}>
                <Icon name="check2" /> Settle the discrepancy
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="otsec">
        <h4 className="oth" style={{ marginTop: 0 }}>
          Who entered and confirmed
        </h4>
        <div className="trail">
          {r.trail.map((t, j) => (
            <div key={j}>
              <i className={TRAIL_DOT[t.action]}></i>
              <div>
                <b>{TRAIL_TEXT[t.action]}</b>
                <span data-noi18n>{t.by}</span>
                <small>{deadlineText(t.at)}</small>
              </div>
            </div>
          ))}
          {current ? (
            <div className="pend">
              <i></i>
              <div>
                <b>{r.trail.length || r.lays.length ? "Waiting for the factory to confirm" : "Nothing is entered yet"}</b>
              </div>
            </div>
          ) : null}
        </div>
      </div>
      <div className="otsec">
        <h4 className="oth" style={{ marginTop: 0 }}>{`Report · ${form}`}</h4>
        <ReportFields report={r} />
        {cutting ? <Cutting lot={lot} report={r} act={maker && current ? act : undefined} buyer={role === "buyer"} /> : null}
      </div>
      <StageFiles code={order.code} lot={lot.code} stage={i} files={r.files} canChange={maker && current} onChanged={onChanged} />
    </div>
  );
}

const isImage = (f: OrderFile) => f.mime.startsWith("image/");

/** The photos and documents of a stage. A factory attaches and removes them while the stage is open. */
function StageFiles({ code, lot, stage, files, canChange, onChanged }: { code: string; lot: string; stage: number; files: OrderFile[]; canChange: boolean; onChanged: (d: LotDetails) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const base = `/api/orders/${encodeURIComponent(code)}/files`;
  const photos = files.filter(isImage);
  const docs = files.filter((f) => !isImage(f));

  const attach = async (picked: FileList | null) => {
    if (!picked?.length || busy) return;
    setBusy(true);
    for (const file of Array.from(picked)) {
      if (file.size > FILE_RULES.maxBytes) {
        toast(messageOf(new ApiError(413, "file_too_large")));
        continue;
      }
      const form = new FormData();
      form.append("file", file);
      form.append("lot", lot);
      form.append("stage", String(stage));
      try {
        onChanged(await api<LotDetails>(base, { form }));
      } catch (e) {
        toast(messageOf(e));
        break;
      }
    }
    setBusy(false);
    if (input.current) input.current.value = "";
  };
  const remove = async (f: OrderFile) => {
    try {
      onChanged(await api<LotDetails>(`${base}/${f.id}`, { method: "DELETE" }));
      toast("Deleted");
    } catch (e) {
      toast(messageOf(e));
    }
  };
  if (!files.length && !canChange) return null;

  return (
    <div className="otsec">
      <div className="ch" style={{ marginBottom: 8 }}>
        <h4 className="oth" style={{ margin: 0 }}>
          Photos and documents
        </h4>
        {canChange && files.length < ORDER_RULES.maxStageFiles ? (
          <label className="btn s" style={{ cursor: "pointer" }}>
            <Icon name="upload" /> {busy ? "Uploading…" : "Attach file"}
            <input ref={input} type="file" hidden multiple accept={FILE_RULES.documentAccept} disabled={busy} onChange={(e) => attach(e.target.files)} />
          </label>
        ) : null}
      </div>
      {photos.length ? (
        <div className="otph">
          {photos.map((f) => (
            <div key={f.id} className="ph">
              <a href={orderFileUrl(code, f)} target="_blank" rel="noopener noreferrer" title={f.fileName}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={orderFileUrl(code, f)} alt={f.fileName} loading="lazy" />
              </a>
              {canChange ? (
                <button type="button" className="ib" aria-label="Delete" onClick={() => remove(f)}>
                  <Icon name="x" />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      {docs.length ? (
        <div className="list" style={{ marginTop: photos.length ? 10 : 0 }}>
          {docs.map((f) => (
            <FileRow key={f.id} code={code} f={f} onRemove={canChange ? () => remove(f) : undefined} />
          ))}
        </div>
      ) : null}
      {!files.length ? <p className="sm mut">No files yet. Attach photos of the stage, or its documents (PDF, DOCX, XLSX).</p> : null}
    </div>
  );
}

/** One file as a list row, with a link that opens it. */
export function FileRow({ code, f, about, onRemove }: { code: string; f: OrderFile; about?: ReactNode; onRemove?: () => void }) {
  return (
    <div className="li">
      <div className="ico">
        <Icon name="doc" />
      </div>
      <div className="tx">
        <b data-noi18n>{f.fileName}</b>
        <span>
          {about}
          {about ? " · " : null}
          <bdi data-noi18n>{fileSize(f.size)}</bdi>
          {" · "}
          {fd(f.createdAt.slice(0, 10))}
        </span>
      </div>
      <a className="btn s" href={orderFileUrl(code, f)} target="_blank" rel="noopener noreferrer">
        Open file
      </a>
      {onRemove ? (
        <button type="button" className="btn s r" aria-label="Delete" onClick={onRemove}>
          <Icon name="x" />
        </button>
      ) : null}
    </div>
  );
}
