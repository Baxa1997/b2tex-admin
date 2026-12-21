"use client";
/**
 * Pieces shared by the screens that show companies from the backend
 * (/maker/profile, /maker/audit, /admin/manufacturers, /admin/audit).
 * Text that people typed in (names, addresses, values) is wrapped in
 * <bdi data-noi18n>, so the translator leaves it alone. Use <bdi>, not <span>:
 * inside key/value cards the stylesheet styles every span as a label line.
 */
import { Fragment, useState, type ReactNode } from "react";
import { COMPANY_FIELDS, fieldDef, type AdminStatus, type Company, type CompanyField, type CompanyValues, type PassportChange, type VerificationRequest } from "@/data/backend";
import type { Tier, Tone } from "@/data/types";
import { DIRN, REG, TIER_OF_STATUS } from "@/data/reference";
import { closeModal, toast } from "@/core/store/ui";
import { ModalFrame, SimpleTable } from "@/ui";
import { cx, fd, fmt } from "@/lib/format";

/** "19 Dec 2026" from an ISO time ("—" when empty). */
export const day = (iso: string) => (iso ? fd(iso.slice(0, 10)) : "—");

/** Whole days since an ISO time. */
export const daysSince = (iso: string) => (iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000)) : 0);

export const regionName = (c: { region: string }) => (c.region && c.region in REG ? REG[c.region as keyof typeof REG][0] : "");
/** The region's name, unless the city already says it ("Samarkand" in the Samarkand region). */
export const regionAfterCity = (c: { city: string; region: string }) => (regionName(c).toLowerCase() === c.city.trim().toLowerCase() ? "" : regionName(c));
export const directionName = (c: { direction: string }) => (c.direction && c.direction in DIRN ? DIRN[c.direction as keyof typeof DIRN] : "");
export const tierOf = (c: Company): Tier => TIER_OF_STATUS[c.makerStatus];

/** Text typed in by a person: shown as it is, never translated. "—" when empty. */
export const typed = (v: string | number | null | undefined) => (v == null || v === "" ? "—" : <bdi data-noi18n>{v}</bdi>);

/**
 * A factory's name as this user may see it: the company's own name (never
 * translated), or "Factory T-2041" while it is hidden from a buyer.
 */
export const FactoryName = ({ f }: { f: { code: string; name: string | null } }) => (f.name === null ? <>{`Factory ${f.code}`}</> : <bdi data-noi18n>{f.name}</bdi>);

/** Tone of each admin status (as in the prototype). */
export const ADMIN_STATUS_TONE: Record<AdminStatus, Tone> = { "Basic registration": "nt", "Checkup requested": "wa", Verified: "", Audited: "ok", Blocked: "no" };

export const REQUEST_STATUS: Record<VerificationRequest["status"], [string, Tone]> = {
  new: ["New", ""],
  called: ["Phone check done", "wa"],
  approved: ["Approved", "ok"],
  rejected: ["Rejected", "no"],
};
export const askName = (r: { ask: string }) => (r.ask === "audit" ? "Audit" : "Verification");

/** State of an edit that is not published yet: label and tone. */
export const CHANGE_STATE: Record<PassportChange["status"], [string, Tone]> = { draft: ["Not sent yet", "nt"], sent: ["On moderation", "wa"], returned: ["Returned", "no"] };

/** The tag next to something that waits for moderation. Not a <span>: see the note at the top. */
export function ChangeTag({ status }: { status: PassportChange["status"] }) {
  const [label, tone] = CHANGE_STATE[status];
  return (
    <i className={cx("pill", tone)} style={{ fontStyle: "normal" }}>
      {label}
    </i>
  );
}

/** A link a person typed in, opened in a new tab. Only http(s) addresses become links. */
export function ExternalLink({ url }: { url: string }) {
  let host = "";
  try {
    const u = new URL(url);
    if (u.protocol === "https:" || u.protocol === "http:") host = u.hostname.replace(/^www\./, "") + (u.pathname.length > 1 ? "/…" : "");
  } catch {
    // not an address: shown as text below
  }
  return host ? (
    <a href={url} target="_blank" rel="noopener noreferrer" data-noi18n>
      {host}
    </a>
  ) : (
    <bdi data-noi18n>{url}</bdi>
  );
}

/** A passport value as text: region and direction keys become names, numbers get separators, empty becomes "—". */
export function valueText(field: CompanyField, v: string | number | null | undefined): string {
  if (v == null || v === "") return "—";
  if (field === "region") return regionName({ region: String(v) }) || String(v);
  if (field === "direction") return directionName({ direction: String(v) }) || String(v);
  // A year is a number too, but is not written "2,009".
  if (typeof v === "number" && field !== "foundedYear") return fmt(v);
  return String(v);
}

/** Region and specialisation come from fixed lists and are translated; the rest is typed in by people. */
const fromList = (f: CompanyField) => f === "region" || f === "direction";

/** One passport value; `data-noi18n` unless it comes from a fixed list. */
export function Value({ field, value }: { field: CompanyField; value: string | number | null | undefined }) {
  const t = valueText(field, value);
  if (fromList(field) || t === "—") return <>{t}</>;
  if (fieldDef(field).kind === "url") return <ExternalLink url={String(value)} />;
  return <bdi data-noi18n>{t}</bdi>;
}

/**
 * Passport fields as key/value rows. With `change`, an edited field shows the
 * proposed value and its moderation state.
 */
export function fieldRows(c: Company, keys: readonly CompanyField[], change?: PassportChange | null): [string, ReactNode][] {
  return keys.map((key) => {
    const f = fieldDef(key);
    if (!change || !(key in change.changes)) return [f.label, <Value key={key} field={key} value={c[key]} />];
    return [
      f.label,
      // Not a <span>: inside a key/value card the stylesheet turns every span into a label line.
      <Fragment key={key}>
        <Value field={key} value={change.changes[key]} /> <ChangeTag status={change.status} />
      </Fragment>,
    ];
  });
}

/** Edited fields waiting for moderation: field, published value, proposed value. */
export function ChangeTable({ company, changes }: { company: Company; changes: CompanyValues }) {
  const rows = COMPANY_FIELDS.filter((f) => f.key in changes);
  return (
    <SimpleTable
      rows={rows}
      cols={[
        { label: "Field", render: (f) => <b>{f.label}</b> },
        { label: "Published now", render: (f) => <Value field={f.key} value={company[f.key]} /> },
        {
          label: "Proposed",
          render: (f) => (
            <b>
              <Value field={f.key} value={changes[f.key]} />
            </b>
          ),
        },
      ]}
    />
  );
}

/** A dialog that asks for a comment the other side will read (returning edits, rejecting a file). */
export function CommentDialog({ title, label, action, onSubmit }: { title: string; label: string; action: string; onSubmit: (comment: string) => void }) {
  const [comment, setComment] = useState("");
  return (
    <ModalFrame
      title={title}
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button
            type="button"
            className="btn m"
            onClick={() => {
              if (!comment.trim()) return toast("Write a comment first.");
              closeModal();
              onSubmit(comment.trim());
            }}
          >
            {action}
          </button>
        </>
      }
    >
      <div className="fld">
        <label htmlFor="cd-c">
          {label} <em>*</em>
        </label>
        <textarea className="in" id="cd-c" rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>
    </ModalFrame>
  );
}

/** A dialog that asks once more before something that cannot be undone. */
export function ConfirmDialog({ title, children, action, onConfirm }: { title: string; children: ReactNode; action: string; onConfirm: () => void }) {
  return (
    <ModalFrame
      title={title}
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button
            type="button"
            className="btn r"
            onClick={() => {
              closeModal();
              onConfirm();
            }}
          >
            {action}
          </button>
        </>
      }
    >
      <p className="mut">{children}</p>
    </ModalFrame>
  );
}

/** The error line under a form. */
export const FormError = ({ text }: { text: string }) =>
  text ? (
    <p className="login-err" role="alert" style={{ marginTop: 10 }}>
      {text}
    </p>
  ) : null;
