"use client";
/**
 * Admin → Audit (/admin/audit, /admin/audit/{code}): verification and audit
 * applications from factories. On a request's card the moderator checks the
 * company against the audit standard, looks through its documents and photos,
 * logs phone checks, moves the request through its stages and sets Emerald or
 * Turquoise, or rejects with a mandatory comment. A decision changes the
 * factory's passport status at once.
 *
 * Data: /api/admin/requests (ucode tables `verification_request`,
 * `verification_call`, `verification_event`, plus the company's `company_file`
 * and `audit_value` rows).
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import { CALL_RESULTS, STAGES, STAGE_LABEL, type RequestDetails, type Stage, type VerificationCall, type VerificationRequest } from "@/data/backend";
import { api, messageOf, useApi } from "@/core/api";
import { navLabel } from "@/core/nav";
import { useRoute } from "@/core/route";
import { initials } from "@/core/store/auth";
import { closeModal, openModal, toast, useUi } from "@/core/store/ui";
import { KvCard, ListView, LoadError, Loading, ModalFrame, Page, Pill, RecordPage, Select, SimpleTable, TableCard, type ListConfig, type RecordTab } from "@/ui";
import { AuditTables, ratingText, type CheckValue } from "./AuditTables";
import { DocumentsTab, PhotosTab } from "./Files";
import { FormError, REQUEST_STATUS, askName, day, daysSince, directionName, regionName, typed } from "./real";

type List = { requests: VerificationRequest[] };

export default function AdminAudit() {
  const { rest } = useRoute();
  const { data, error, reload } = useApi<List>("/api/admin/requests");
  const items = data?.requests;
  const config = useMemo<ListConfig<VerificationRequest>>(
    () => ({
      key: "acheck",
      items: items ?? [],
      id: (x) => x.code,
      title: (x) => <bdi data-noi18n>{x.company.name}</bdi>,
      titleText: (x) => x.company.name,
      titleTyped: true,
      sub: (x) => `${askName(x)} request${regionName(x.company) ? ` · ${regionName(x.company)}` : ""}`,
      status: (x) => <Pill tone={REQUEST_STATUS[x.status][1]}>{REQUEST_STATUS[x.status][0]}</Pill>,
      tone: (x) => REQUEST_STATUS[x.status][1],
      group: (x) => REQUEST_STATUS[x.status][0],
      groups: ["New", "Phone check done"],
      empty: "Queue is empty.",
      date: (x) => x.createdAt.slice(0, 10),
      dateLabel: "Submitted",
      cardKv: (x) => [
        ["Asks for", askName(x)],
        ["Direction", directionName(x.company) || "—"],
      ],
      cols: [
        {
          label: "Company",
          typed: true,
          hideInDetail: true,
          text: (x) => `${x.company.name} ${x.code}`,
          render: (x) => (
            <>
              <b data-noi18n>{x.company.name}</b>
              <div className="sm mut" data-noi18n>
                {x.code}
              </div>
            </>
          ),
        },
        { label: "Asks for", render: (x) => <Pill tone={x.ask === "audit" ? "ok" : ""}>{askName(x)}</Pill>, text: askName },
        { label: "Region", render: (x) => regionName(x.company) || "—" },
        { label: "Direction", render: (x) => directionName(x.company) || "—" },
        { label: "Submitted", render: (x) => day(x.createdAt) },
        { label: "In queue", render: (x) => `${daysSince(x.createdAt)} days`, className: "r num" },
      ],
    }),
    [items]
  );

  if (rest[0]) return <RequestPage key={rest[0]} code={rest[0]} queue={items ?? []} onChanged={reload} />;
  return (
    <Page
      live
      title="Audit"
      sub="Verification and audit applications from factories. Log the phone check, then set the passport status or reject with a comment the factory will read."
    >
      {items ? <ListView config={config} /> : error ? <LoadError error={error} reload={reload} /> : <Loading kind="list" />}
    </Page>
  );
}

function RequestPage({ code, queue, onChanged }: { code: string; queue: VerificationRequest[]; onChanged: () => void }) {
  const { role, view, link, go } = useRoute();
  const path = `/api/admin/requests/${encodeURIComponent(code)}`;
  const { data, error, reload, setData } = useApi<RequestDetails>(path);
  const [comment, setComment] = useState("");
  const [result, setResult] = useState<string>(CALL_RESULTS[0]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const back = link("audit");
  const backLabel = navLabel(role, view);

  if (!data)
    return (
      <Page
        eyebrow={
          <Link className="back" href={back}>
            {`← ${backLabel}`}
          </Link>
        }
        title="Audit request"
        live
      >
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const x = data.request;
  const c = x.company;
  const calls = x.calls ?? [];
  const events = x.events ?? [];
  const open = x.status === "new" || x.status === "called";
  const [st, tone] = REQUEST_STATUS[x.status];
  const i = queue.findIndex((q) => q.code === x.code);
  const photos = data.files.filter((f) => f.kind === "photo").length;

  /** Runs an action on the request; the answer is the card's new state. Resolves to "" or the error text. */
  const post = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      setData(await api<RequestDetails>(path, { body }));
      onChanged();
      return "";
    } catch (e) {
      return messageOf(e);
    } finally {
      setBusy(false);
    }
  };
  /** An audit check is written to the company, then the card is read again. */
  const check: CheckValue = async (input) => {
    try {
      await api(`/api/admin/manufacturers/${encodeURIComponent(c.id)}`, { body: { action: "audit-value", ...input } });
      await reload();
      return "";
    } catch (e) {
      return messageOf(e);
    }
  };

  const onDecide = async (decision: "audited" | "verified" | "rejected") => {
    if (busy) return;
    const text = comment.trim();
    if (decision === "rejected" && !text) {
      // The comment field lives on the Application tab: open it and focus the field.
      useUi.getState().setTab("dt-acheck", "app");
      setTimeout(() => document.getElementById("vc")?.focus(), 0);
      toast("Rejection needs a comment");
      return;
    }
    const problem = await post({ action: "decide", decision, comment: text });
    if (problem) return toast(problem);
    go("audit");
    toast(decision === "rejected" ? "Rejected · the factory sees your comment" : `${c.name} is now ${decision === "audited" ? "Emerald" : "Turquoise"}`);
  };

  const onCall = async () => {
    if (busy) return;
    const problem = await post({ action: "call", result, note: note.trim() });
    if (problem) return toast(problem);
    setNote("");
    toast("Call logged");
  };

  const decisionText = x.decision === "rejected" ? "Request rejected" : x.decision === "audited" ? "Set to Emerald" : "Set to Turquoise";
  // Newest first: stage moves and the decision from the history, and the moderator's calls.
  const history = [
    ...events.map((e) => ({ at: e.at, who: e.actor, event: e.stage === "decision" ? decisionText : STAGE_LABEL[e.stage], note: e.note })),
    ...calls.map((k) => ({ at: k.at, who: k.moderator, event: `Phone check · ${k.result}`, note: k.note })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const tabs: RecordTab[] = [
    { id: "std", label: "Audit standard", content: <AuditTables audit={data.audit} mode="admin" files={data.files} onCheck={check} /> },
    {
      id: "app",
      label: "Application",
      content: (
        <>
          <KvCard
            title="Application data"
            rows={[
              ["Asks for", askName(x)],
              ["Production address", typed(x.address)],
              ["Sewing lines", x.sewingLines ?? "—"],
              ["Note", typed(x.note)],
              ["Filled in by", typed(x.submittedBy)],
              ["Submitted", day(x.createdAt)],
              ["INN", typed(c.inn)],
              ["Region", regionName(c) || "—"],
              ["Direction", directionName(c) || "—"],
              ["Director", typed(c.director)],
            ]}
          />
          {open ? (
            <div className="card">
              <div className="fld">
                <label htmlFor="vc">
                  Comment <em>*</em> required for rejection
                </label>
                <input className="in" id="vc" placeholder="What the factory must fix" maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
              </div>
            </div>
          ) : (
            <KvCard
              title="Decision"
              rows={[
                ["Decision", x.decision === "rejected" ? "Rejected" : x.decision === "audited" ? "Set to Emerald" : "Set to Turquoise"],
                ["Decided", day(x.decidedAt)],
                ["Decided by", typed(x.decidedBy)],
                ["Comment", typed(x.decisionComment)],
              ]}
            />
          )}
        </>
      ),
    },
    {
      id: "call",
      label: "Phone check",
      count: calls.length || undefined,
      content: (
        <TableCard title="Phone check log">
          {open ? (
            <>
              <div className="form">
                <div className="fld">
                  <label htmlFor="call">Result</label>
                  <select className="in" id="call" value={result} onChange={(e) => setResult(e.target.value)}>
                    {CALL_RESULTS.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="fld">
                  <label htmlFor="call-note">Note</label>
                  <input className="in" id="call-note" placeholder="What was confirmed" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
                </div>
              </div>
              <button type="button" className="btn m s" style={{ marginTop: 12 }} disabled={busy} onClick={onCall}>
                Log call
              </button>
            </>
          ) : null}
          <SimpleTable<VerificationCall>
            rows={calls}
            empty="No calls yet"
            cols={[
              { label: "Date", render: (r) => day(r.at) },
              { label: "Moderator", render: (r) => typed(r.moderator) },
              { label: "Result", render: (r) => r.result },
              { label: "Note", render: (r) => typed(r.note) },
            ]}
          />
        </TableCard>
      ),
    },
    { id: "docs", label: "Documents", count: data.files.length - photos || undefined, content: <DocumentsTab files={data.files} mode="admin" org={c.id} onChanged={reload} /> },
    { id: "photos", label: "Photos", count: photos || undefined, content: <PhotosTab files={data.files} mode="admin" org={c.id} onChanged={reload} /> },
    {
      id: "hist",
      label: "History",
      content: (
        <TableCard>
          <SimpleTable<(typeof history)[number]>
            rows={history}
            cols={[
              { label: "Date", render: (r) => day(r.at) },
              { label: "Event", render: (r) => <b>{r.event}</b> },
              { label: "By", render: (r) => typed(r.who) },
              { label: "Note", render: (r) => typed(r.note) },
            ]}
          />
        </TableCard>
      ),
    },
  ];

  return (
    <RecordPage
      live
      tabKey="acheck"
      back={back}
      backLabel={backLabel}
      pager={i > -1 ? { prev: queue[i - 1] ? link("audit", queue[i - 1].code) : undefined, next: queue[i + 1] ? link("audit", queue[i + 1].code) : undefined, index: i, total: queue.length } : undefined}
      avatar={<bdi data-noi18n>{initials(c.name)}</bdi>}
      eyebrow={`${askName(x)} request · ${x.code}`}
      title={<bdi data-noi18n>{c.name}</bdi>}
      badges={
        <>
          <Pill tone={x.ask === "audit" ? "ok" : ""}>{askName(x)}</Pill> <Pill tone={tone}>{st}</Pill> {open ? <Pill tone="nt">{`Stage: ${STAGE_LABEL[x.stage]}`}</Pill> : null}
        </>
      }
      meta={[
        ...(regionName(c) ? ([["map", regionName(c)]] as [string, React.ReactNode][]) : []),
        ...(directionName(c) ? ([["factory", directionName(c)]] as [string, React.ReactNode][]) : []),
        ["event", `Submitted ${day(x.createdAt)}`],
        ...(c.code
          ? ([
              [
                "doc",
                <Link key="card" href={link("manufacturers", c.code)}>
                  Manufacturer card
                </Link>,
              ],
            ] as [string, React.ReactNode][])
          : []),
      ]}
      stats={[
        ["INN", typed(c.inn)],
        ["Days in queue", open ? daysSince(x.createdAt) : "—"],
        ["Phone calls", calls.length],
        ["Photos", photos],
        ["Documents", data.files.length - photos],
        ["Trust rating", ratingText(data.audit)],
        ["Passport now", c.makerStatus === "audited" ? "Emerald" : c.makerStatus === "verified" ? "Turquoise" : "Grey"],
      ]}
      actions={
        open ? (
          <>
            <button type="button" className="btn" disabled={busy} onClick={() => openModal(<StageDialog current={x.stage} onMove={(stage, text) => post({ action: "stage", stage, note: text })} />)}>
              Move to stage
            </button>
            <button type="button" className="btn m" disabled={busy} onClick={() => onDecide("audited")}>
              Set Emerald
            </button>
            <button type="button" className="btn" style={{ borderColor: "var(--tq)", color: "var(--tq)" }} disabled={busy} onClick={() => onDecide("verified")}>
              Set Turquoise
            </button>
            <button type="button" className="btn r" disabled={busy} onClick={() => onDecide("rejected")}>
              Reject
            </button>
          </>
        ) : null
      }
      tabs={tabs}
    />
  );
}

/** Stages a moderator sets by hand; the first and the last are set by applying and by deciding. */
const MOVABLE = STAGES.filter((s): s is "documents" | "visit" | "scoring" => s !== "sent" && s !== "decision");

/** Moves the request to a stage, with a note the factory will read. */
function StageDialog({ current, onMove }: { current: Stage; onMove: (stage: Stage, note: string) => Promise<string> }) {
  const [stage, setStage] = useState<string>(MOVABLE.find((s) => STAGES.indexOf(s) > STAGES.indexOf(current)) ?? MOVABLE[MOVABLE.length - 1]);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const move = async () => {
    if (busy) return;
    setBusy(true);
    const problem = await onMove(stage as Stage, note.trim());
    if (problem) {
      setError(problem);
      return setBusy(false);
    }
    closeModal();
    toast(`Stage: ${STAGE_LABEL[stage as Stage]}`);
  };
  return (
    <ModalFrame
      title="Move to stage"
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button type="button" className="btn m" disabled={busy} onClick={move}>
            Save
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld w">
          <label htmlFor="sg-s">Stage</label>
          <Select id="sg-s" value={stage} onChange={setStage} options={MOVABLE.map((s): [string, string] => [s, STAGE_LABEL[s]])} />
        </div>
        <div className="fld w">
          <label htmlFor="sg-n">Note for the factory</label>
          <textarea className="in" id="sg-n" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was done or what is still needed" />
        </div>
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}
