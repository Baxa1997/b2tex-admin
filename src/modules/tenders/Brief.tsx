"use client";
/**
 * Pieces of a tender's page shared by the buyer's, the factory's and the
 * staff's screens: the progress strip, the specification, the terms, the files
 * and the terms of a proposal.
 *
 * Text the buyer or a factory typed is wrapped in <bdi data-noi18n>, so the
 * translator leaves it alone; text that comes from a template or a fixed list
 * is left to it.
 */
import { Fragment, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { FILE_RULES, fileSize } from "@/data/passport";
import {
  STAGE,
  STAGE_STEPS,
  TENDER_RULES,
  inTashkent,
  priceText,
  slotName,
  tenderFileUrl,
  type Proposal,
  type Tender,
  type TenderConditions,
  type TenderDetails,
  type TenderFile,
  type TenderSpec,
} from "@/data/tenders";
import { ApiError, api, messageOf } from "@/core/api";
import { toast } from "@/core/store/ui";
import { Icon, Kv, KvCard, Pill, Select, TierBadge, type KvRow } from "@/ui";
import { TIER_OF_STATUS } from "@/data/reference";
import { fd, fmt } from "@/lib/format";
import { ExternalLink, FactoryName, day, typed } from "@/modules/companies/real";

const pad2 = (n: number) => String(n).padStart(2, "0");

/** "27 Dec 2026, 18:00": a moment as Tashkent's clock shows it ("—" for none). */
export function deadlineText(iso: string) {
  const { date, time } = inTashkent(iso);
  return date ? `${fd(date)}, ${time}` : "—";
}

/** Whole days and hours from now until a moment; zeros once it has passed. */
export function timeLeft(iso: string) {
  const left = Math.max(0, Date.parse(iso) - Date.now());
  return { days: Math.floor(left / 86_400_000), hours: Math.floor(left / 3_600_000) % 24 };
}

export const quantityText = (t: Pick<Tender, "quantity">) => `${fmt(t.quantity)} pcs`;
/** "$2.90 / pc", or the words the tender shows when the buyer set no target. */
export const targetText = (t: Pick<Tender, "targetPrice">) => (t.targetPrice ? `${priceText(t.targetPrice)} / pc` : "Target price not set");
export const stagePill = (t: Pick<Tender, "stage">) => <Pill tone={STAGE[t.stage][1]}>{STAGE[t.stage][0]}</Pill>;

/** A tender's payment terms: a fixed phrase, or the buyer's own words. */
export const PaymentText = ({ t }: { t: Pick<Tender, "payment" | "paymentTyped"> }) => (t.paymentTyped ? <bdi data-noi18n>{t.payment}</bdi> : <>{t.payment}</>);

/** The category of a tender: each part is its own piece of text, so each is translated. */
export const Category = ({ path }: { path: string[] }) => (
  <>
    {path.map((p, i) => (
      <Fragment key={i}>
        {i ? " / " : null}
        {p}
      </Fragment>
    ))}
  </>
);

/** Where the tender stands: published, collecting proposals, under review, winner chosen. */
export function StageStrip({ tender: t }: { tender: Tender }) {
  // The step the tender is at; a closed tender stops at the step it was closed in.
  const at = t.stage === "collecting" ? 1 : t.stage === "awarded" ? 4 : t.stage === "review" ? 2 : Date.parse(t.closedAt) < Date.parse(t.deadlineAt) ? 1 : 2;
  const sub = [day(t.createdAt), `until ${deadlineText(t.deadlineAt)}`, t.stage === "collecting" ? "after the deadline" : t.proposals === 1 ? "1 proposal" : `${t.proposals} proposals`, t.awardedAt ? day(t.awardedAt) : "—"];
  return (
    <ol className="audsteps s4" style={{ marginTop: 4 }}>
      {STAGE_STEPS.map((name, i) => {
        const done = i < at;
        return (
          <li key={name} className={done ? "d" : i === at && t.stage !== "closed" ? "c" : undefined}>
            <i>{done ? <Icon name="check" /> : i + 1}</i>
            <b>{name}</b>
            <span>{sub[i]}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** The specification as it was published: one card per section of the template. */
export function SpecCards({ spec }: { spec: TenderSpec }) {
  return (
    <>
      {spec.sections.map((s, si) => (
        <div key={si} className="card tnsec">
          <div className="tnsn">
            <b className="num">{pad2(si + 1)}</b>
            <div>
              <h3>{s.name}</h3>
              <p className="sm mut">{s.about}</p>
            </div>
          </div>
          {s.kind === "fields" ? (
            <div className="kv kv3">
              {s.fields.map((f, i) => (
                <div key={i}>
                  <span>{f.label}</span>
                  <b>{!f.value ? "—" : f.typed ? <bdi data-noi18n>{f.value}</bdi> : f.value}</b>
                </div>
              ))}
            </div>
          ) : (
            <ul className="tnchk">
              {s.checks.length ? (
                s.checks.map((c, i) => (
                  <li key={i}>
                    <Icon name="check" />
                    <span>{c}</span>
                  </li>
                ))
              ) : (
                <li className="mut">No extra requirements</li>
              )}
            </ul>
          )}
        </div>
      ))}
      {spec.extra ? (
        <div className="card">
          <h3 style={{ marginBottom: 10 }}>Additional requirements</h3>
          <p style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
            <bdi data-noi18n>{spec.extra}</bdi>
          </p>
        </div>
      ) : null}
    </>
  );
}

/** The terms of a tender: quantity, price, delivery, payment, standards, samples. */
export function ConditionsCard({ tender: t, conditions: c }: { tender: Tender; conditions: TenderConditions }) {
  const none = <i className="mut" style={{ fontStyle: "normal" }}>Not set</i>;
  const sample: ReactNode[] = [];
  if (c.sampleSend) sample.push(c.sampleAddress ? <Fragment key="s">{"Send to: "}<bdi data-noi18n>{c.sampleAddress}</bdi></Fragment> : <Fragment key="s">Send the sample</Fragment>);
  if (c.sampleMeet) sample.push(<Fragment key="m">Meet in person</Fragment>);
  const rows: KvRow[] = [
    ["Quantity", quantityText(t)],
    ["Target price", targetText(t)],
    ["Incoterms", t.incoterms || "—"],
    ["Payment", <PaymentText key="p" t={t} />],
    ["Destination country", c.country || "—"],
    ["Delivery place", typed(c.place)],
    ["Map address", c.mapUrl ? <ExternalLink url={c.mapUrl} /> : "—"],
    ["Standards", c.standards.length ? c.standards.join(", ") : "None selected"],
    ["Certificate required to submit a proposal", c.certificate || "No requirement"],
    [
      "Sample handover",
      sample.length
        ? sample.map((x, i) => (
            <Fragment key={i}>
              {i ? " · " : null}
              {x}
            </Fragment>
          ))
        : none,
    ],
    ["Sample type", c.sampleTypes.length ? c.sampleTypes.join(", ") : none],
    ["Sample deadline", c.sampleDeadlineAt ? `${deadlineText(c.sampleDeadlineAt)}, Tashkent time` : none],
    ["Buyer's role in the order", c.role || "—"],
    ["Proposals close", `${deadlineText(t.deadlineAt)}, Tashkent time`],
  ];
  return <KvCard title="Tender conditions" rows={rows} />;
}

/** One file as a list row, with a link that opens it. */
function FileRow({ code, f, onRemove }: { code: string; f: TenderFile; onRemove?: () => void }) {
  return (
    <div className="li">
      <div className="ico">
        <Icon name="doc" />
      </div>
      <div className="tx">
        <b data-noi18n>{f.fileName}</b>
        <span>
          {slotName(f.slot)}
          {" · "}
          <bdi data-noi18n>{fileSize(f.size)}</bdi>
          {" · "}
          {day(f.createdAt)}
        </span>
      </div>
      <a className="btn s" href={tenderFileUrl(code, f)} target="_blank" rel="noopener noreferrer">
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

/** Files as a plain list ("" when there are none). */
export const FileList = ({ code, files }: { code: string; files: TenderFile[] }) =>
  files.length ? (
    <div className="list">
      {files.map((f) => (
        <FileRow key={f.id} code={code} f={f} />
      ))}
    </div>
  ) : null;

/**
 * The files of a tender (the buyer's) or of a proposal (a factory's). With
 * `canChange`, the side that owns them may attach and remove files: the
 * server allows it while the tender takes proposals.
 */
export function FilesCard({
  code,
  title,
  files,
  slots,
  canChange,
  empty,
  onChanged,
}: {
  code: string;
  title: string;
  files: TenderFile[];
  /** What a file can be: [slot, name]. */
  slots: [string, string][];
  canChange: boolean;
  empty: string;
  onChanged: (d: TenderDetails) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [slot, setSlot] = useState(slots[0][0]);
  const [busy, setBusy] = useState(false);
  const base = `/api/tenders/${encodeURIComponent(code)}/files`;
  const canAttach = canChange && files.length < TENDER_RULES.maxFiles;

  const attach = async (file: File | undefined) => {
    if (!file || busy) return;
    if (file.size > FILE_RULES.maxBytes) return toast(messageOf(new ApiError(413, "file_too_large")));
    setBusy(true);
    const form = new FormData();
    form.append("file", file);
    form.append("slot", slot);
    try {
      onChanged(await api<TenderDetails>(base, { form }));
      toast("File attached");
    } catch (e) {
      toast(messageOf(e));
    }
    setBusy(false);
    if (input.current) input.current.value = "";
  };
  const remove = async (f: TenderFile) => {
    try {
      onChanged(await api<TenderDetails>(`${base}/${f.id}`, { method: "DELETE" }));
      toast("Deleted");
    } catch (e) {
      toast(messageOf(e));
    }
  };

  return (
    <div className="card">
      <div className="ch">
        <h3>{title}</h3>
        {canAttach ? (
          <div className="acts">
            <Select value={slot} onChange={setSlot} options={[...slots, ["other", "Other file"]]} ariaLabel="What the file is" style={{ width: "auto" }} />
            <label className="btn s" style={{ cursor: "pointer" }}>
              <Icon name="upload" /> {busy ? "Uploading…" : "Attach file"}
              <input ref={input} type="file" hidden accept={FILE_RULES.documentAccept} disabled={busy} onChange={(e) => attach(e.target.files?.[0])} />
            </label>
          </div>
        ) : null}
      </div>
      {files.length ? (
        <div className="list">
          {files.map((f) => (
            <FileRow key={f.id} code={code} f={f} onRemove={canChange ? () => remove(f) : undefined} />
          ))}
        </div>
      ) : (
        <p className="sm mut">{empty}</p>
      )}
      {canChange ? <p className="sm mut" style={{ marginTop: 12 }}>{`PDF, JPEG, PNG, WebP, DOCX or XLSX, up to 10 MB each · ${files.length} of ${TENDER_RULES.maxFiles}`}</p> : null}
    </div>
  );
}

/** The factory of a proposal: its name (or "Factory T-2041" while hidden from a buyer), passport colour and place. */
export function ProposalFactory({ f, href }: { f: Proposal["factory"]; href?: string }) {
  const name = <FactoryName f={f} />;
  return (
    <>
      <b>{href ? <Link href={href}>{name}</Link> : name}</b>
      <div className="sm mut">
        <bdi data-noi18n>{f.code}</bdi>
        {f.city ? " · " : null}
        {f.city ? <bdi data-noi18n>{f.city}</bdi> : null}
      </div>
    </>
  );
}
export const proposalTier = (p: Proposal) => <TierBadge tier={TIER_OF_STATUS[p.factory.makerStatus]} />;
/** "9 of 10 sections" */
export const meetsText = (p: Proposal) => `${p.compliance.filter(Boolean).length} of ${p.compliance.length} sections`;

/** Everything a proposal says: its terms, the sections it does not meet, the comment and the files. */
export function ProposalBody({ code, p, spec }: { code: string; p: Proposal; spec: TenderSpec }) {
  const unmet = spec.sections.filter((_, i) => p.compliance[i] === false);
  return (
    <>
      <Kv
        cols={3}
        rows={[
          ["Unit price", `${priceText(p.unitPrice)} / pc`],
          ["Bulk lead time", `${p.bulkLeadDays} days`],
          ["Sample lead time", p.sampleLeadDays ? `${p.sampleLeadDays} days` : "—"],
          ["MOQ", p.moq ? `${fmt(p.moq)} pcs` : "—"],
          ["Monthly capacity", typed(p.capacity)],
          ["Incoterms", p.incoterms || "—"],
          ["Payment", p.payment || "—"],
          ["Offer valid until", p.validUntil ? fd(p.validUntil) : "—"],
          ["Meets requirements", meetsText(p)],
          ["Sent", day(p.sentAt)],
          ...(p.sentBy ? ([["Sent by", typed(p.sentBy)]] as KvRow[]) : []),
        ]}
      />
      {unmet.length ? (
        <div style={{ marginTop: 14 }}>
          <div className="eb">Sections not met in full</div>
          <ul className="tnchk" style={{ marginTop: 8 }}>
            {unmet.map((s, i) => (
              <li key={i}>
                <Icon name="x" />
                <span>{s.name}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {p.comment ? (
        <p className="mut" style={{ marginTop: 14, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
          <bdi data-noi18n>{p.comment}</bdi>
        </p>
      ) : null}
      {p.sampleRequestedAt ? (
        <p className="sm" style={{ marginTop: 14 }}>
          {`Sample requested ${day(p.sampleRequestedAt)}`}
          {" · "}
          {p.sampleSentAt ? `Sample sent ${day(p.sampleSentAt)}` : "Sample not sent yet"}
          {p.sampleNote ? " · " : null}
          {p.sampleNote ? <bdi data-noi18n>{p.sampleNote}</bdi> : null}
        </p>
      ) : null}
      {p.files.length ? (
        <div style={{ marginTop: 14 }}>
          <FileList code={code} files={p.files} />
        </div>
      ) : null}
    </>
  );
}
