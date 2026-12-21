"use client";
/**
 * Maker → Company & verification (/maker/profile): the factory's own passport.
 *
 * Everything here is real data from GET /api/passport:
 *  - the published passport in its sections (company details, capacity,
 *    equipment, team, photos, documents, ...), and the edits waiting for a
 *    moderator. Every edit of a field or a list is moderated:
 *    save -> send -> approved or returned with a comment;
 *  - the verification status, and the application for verification or audit;
 *  - the audit standard with the values B2Tex confirmed (sent from /maker/audit).
 * Photos and documents are moderated one by one, apart from the passport edits.
 */
import { useEffect, useState } from "react";
import { FIELD_SETS, changeCount, fieldDef, type CompanyField, type FieldSet, type Passport } from "@/data/backend";
import { SECTIONS, type SectionKey, type SectionRow } from "@/data/passport";
import type { Tier } from "@/data/types";
import { DIRS, REG, REGION_KEYS } from "@/data/reference";
import { ApiError, api, messageOf, useApi } from "@/core/api";
import { initials, useAuth } from "@/core/store/auth";
import { useSession } from "@/core/store/session";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { Icon, LoadError, Loading, ModalFrame, Page, Pill, SectionTabs, Select, Steps, TierBadge } from "@/ui";
import { fmt } from "@/lib/format";
import { ratingText } from "./AuditTables";
import { PASSPORT_GROUPS, passportTabs } from "./PassportTabs";
import { FormError, REQUEST_STATUS, askName, day, directionName, regionAfterCity, tierOf, typed } from "./real";

export default function MakerProfile() {
  const { data, error, reload, setData } = useApi<Passport>("/api/passport");
  const [busy, setBusy] = useState(false);

  // A decision or an approved edit changes what the shell shows (passport colour, name).
  useEffect(() => {
    if (!data) return;
    const org = useAuth.getState().me?.org;
    if (useSession.getState().mst !== data.company.makerStatus) useSession.setState({ mst: data.company.makerStatus });
    if (org && (org.makerStatus !== data.company.makerStatus || org.name !== data.company.name || org.city !== data.company.city)) void useAuth.getState().load();
  }, [data]);

  // Links from locked sections point at the verification card (#verification).
  const loaded = Boolean(data);
  useEffect(() => {
    if (loaded && window.location.hash === "#verification") document.getElementById("verification")?.scrollIntoView({ block: "start" });
  }, [loaded]);

  if (!data)
    return (
      <Page live title="Company & verification">
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const { company: c, change } = data;
  const n = changeCount(change);
  const labels = change ? [...Object.keys(change.changes).map((k) => fieldDef(k as CompanyField).label), ...Object.keys(change.sections).map((k) => SECTIONS[k as SectionKey].title)] : [];
  const canSend = Boolean(change && change.status !== "sent");

  const send = async () => {
    if (busy || !canSend) return;
    setBusy(true);
    try {
      setData(await api<Passport>("/api/passport", { body: { action: "send" } }));
      toast("Sent for moderation");
    } catch (e) {
      toast(messageOf(e));
    }
    setBusy(false);
  };
  const edit = (set: FieldSet) => openModal(<FieldsDialog passport={data} set={set} onSaved={setData} />, { wide: FIELD_SETS[set].length > 6 });
  /** Saves a new version of a list as a draft. Resolves to "" or the error text. */
  const saveSection = async (section: SectionKey, rows: SectionRow[]) => {
    try {
      setData(await api<Passport>("/api/passport", { method: "PUT", body: { section, rows } }));
      return "";
    } catch (e) {
      return messageOf(e);
    }
  };

  const banner = !change ? (
    <div className="note pmod ok">
      <Icon name="check" />
      <div>
        <b>{data.lastApprovedAt ? "Passport published" : "No changes waiting"}</b>
        <span>
          {data.lastApprovedAt
            ? `Last approved ${day(data.lastApprovedAt)}. Edit any section; changes go to the moderator before they are published.`
            : "Fill in the sections of your passport. Changes go to the moderator before they are published."}
        </span>
      </div>
    </div>
  ) : change.status === "sent" ? (
    <div className="note i pmod">
      <Icon name="clock" />
      <div>
        <b>
          On moderation · <span className="num">{n}</span> {n === 1 ? "change" : "changes"}
        </b>
        <span>{`Sent ${day(change.sentAt)}. A moderator checks them, usually within one working day. The passport shows the last approved version until then.`}</span>
      </div>
    </div>
  ) : (
    <div className="note pmod">
      <Icon name={change.status === "returned" ? "x" : "edit"} />
      <div>
        <b>
          {change.status === "returned" ? "Returned by the moderator · " : null}
          <span className="num">{n}</span> {change.status === "returned" ? (n === 1 ? "change" : "changes") : n === 1 ? "change not sent yet" : "changes not sent yet"}
        </b>
        {change.status === "returned" && change.comment ? <bdi data-noi18n>{change.comment}</bdi> : null}
        <span>{labels.join(" · ")}</span>
      </div>
      <button type="button" className="btn m s" disabled={busy} onClick={send}>
        {change.status === "returned" ? "Send again" : "Send for moderation"}
      </button>
    </div>
  );

  const region = regionAfterCity(c);
  const place = [c.city, region].filter(Boolean);
  const tabs = passportTabs(data, { mode: "maker", onEdit: edit, onSaveSection: saveSection, onFilesChanged: reload });

  return (
    <Page
      live
      title="Company & verification"
      sub="Your digital passport, with the same sections the B2Tex moderator sees. Edit any section and send the changes for moderation."
    >
      {banner}
      <section className="card dhead">
        <div className="dh1">
          <div className="dav" data-noi18n>
            {initials(c.name)}
          </div>
          <div className="dtx">
            <div className="eb">{c.code ? `Manufacturer card · ${c.code}` : "Manufacturer card"}</div>
            <h2 className="dh" data-noi18n>
              {c.name}
            </h2>
            <div className="dbadges">
              <TierBadge tier={tierOf(c)} />
            </div>
            <div className="dmeta">
              {directionName(c) ? (
                <span>
                  <Icon name="factory" />
                  {directionName(c)}
                </span>
              ) : null}
              {place.length ? (
                <span>
                  <Icon name="map" />
                  {/* One element, so the row does not space the parts apart. The city is typed in; the region comes from a list. */}
                  <i style={{ fontStyle: "normal" }}>
                    {c.city ? <bdi data-noi18n>{c.city}</bdi> : null}
                    {c.city && region ? ", " : null}
                    {region || null}
                  </i>
                </span>
              ) : null}
              {c.foundedYear ? (
                <span>
                  <Icon name="event" />
                  {`Founded ${c.foundedYear}`}
                </span>
              ) : null}
              {c.employees ? (
                <span>
                  <Icon name="users" />
                  {`${fmt(c.employees)} employees`}
                </span>
              ) : null}
            </div>
          </div>
          <div className="dacts">
            <button type="button" className="btn" onClick={() => edit("details")}>
              <Icon name="edit" /> Edit company details
            </button>
            <button type="button" className="btn m" disabled={!canSend || busy} onClick={send}>
              <Icon name="send" /> Send for moderation
              {canSend ? (
                <>
                  {" "}
                  <i className="lbd">{n}</i>
                </>
              ) : null}
            </button>
          </div>
        </div>
        <div className="dstats">
          {(
            [
              ["Capacity", typed(c.capacity)],
              ["Min. order", typed(c.moq)],
              ["Lead time", typed(c.leadTime)],
              ["Trust rating", ratingText(data.audit)],
            ] as const
          ).map((x) => (
            <div key={x[0]}>
              <span>{x[0]}</span>
              <b>{x[1]}</b>
            </div>
          ))}
        </div>
      </section>
      <div id="verification" style={{ marginTop: 16 }}>
        <Verification passport={data} onChanged={setData} />
      </div>
      <SectionTabs tabKey="mprof" tabs={tabs} groups={PASSPORT_GROUPS} />
    </Page>
  );
}

const TIER_TEXT = [
  "Profile only. Not in the catalog or on the map. Tenders, Stock Place and requests are closed.",
  "Shown in the catalog in turquoise. Tenders, Stock Place and buyer requests open.",
  "Full access: Gold Base, audit result on the passport and the B2Tex seal.",
];

/** Verification status, the state of the company's application and the button to apply. */
function Verification({ passport, onChanged }: { passport: Passport; onChanged: (p: Passport) => void }) {
  const { company: c, request: r, canApplyFor } = passport;
  const i = c.makerStatus === "basic" ? 0 : c.makerStatus === "verified" ? 1 : 2;
  const open = r && (r.status === "new" || r.status === "called");
  return (
    <div className="card">
      <div className="ch">
        <h3>Verification status</h3>
        {open ? <Pill tone={REQUEST_STATUS[r.status][1]}>{`${askName(r)} · ${REQUEST_STATUS[r.status][0]}`}</Pill> : null}
      </div>
      <Steps items={["Basic registration", "Verified capacity", "B2Tex audit passed"]} current={i + (i === 2 ? 1 : 0)} />
      <div className="g g3" style={{ marginTop: 16 }}>
        {(["gr", "tq", "em"] as Tier[]).map((t, k) => (
          <div key={t} className="card" style={{ background: "var(--deep)", ...(k === i ? { borderColor: "var(--c)" } : {}) }}>
            <div className={`t-${t}`}>
              <TierBadge tier={t} />
            </div>
            <p className="sm mut" style={{ marginTop: 8 }}>
              {TIER_TEXT[k]}
            </p>
          </div>
        ))}
      </div>
      {open ? (
        <div className="note i" style={{ marginTop: 14 }}>
          <Icon name="clock" />
          <div>
            <b>{`${askName(r)} request ${r.code}`}</b>
            <span>
              {r.status === "called"
                ? `Sent ${day(r.createdAt)}. The phone check is done; the moderator will decide next.`
                : `Sent ${day(r.createdAt)}. A moderator will call you on the contacts you left and may visit the factory.`}
            </span>
          </div>
        </div>
      ) : r && r.status === "rejected" ? (
        <div className="note" style={{ marginTop: 14 }}>
          <Icon name="x" />
          <div>
            <b>{`${askName(r)} request ${r.code} was not accepted · ${day(r.decidedAt)}`}</b>
            <div>
              <bdi data-noi18n>{r.decisionComment}</bdi>
            </div>
          </div>
        </div>
      ) : r && r.status === "approved" ? (
        <div className="note ok" style={{ marginTop: 14 }}>
          <Icon name="check" />
          <div>
            <b>{`${askName(r)} request ${r.code} was approved · ${day(r.decidedAt)}`}</b>
            {r.decisionComment ? (
              <div>
                <bdi data-noi18n>{r.decisionComment}</bdi>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
      {canApplyFor.length ? (
        <div className="acts" style={{ marginTop: 14 }}>
          <button type="button" className="btn m" onClick={() => openModal(<ApplyDialog allowed={canApplyFor} onApplied={onChanged} />, { wide: true })}>
            {canApplyFor.includes("verification") ? "Apply for verification" : "Apply for audit"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

const ASK_LABEL = { verification: "Verified capacity (turquoise)", audit: "B2Tex audit (emerald)" } as const;

/** "Apply for verification or audit": creates a verification request for the moderator. */
function ApplyDialog({ allowed, onApplied }: { allowed: ("verification" | "audit")[]; onApplied: (p: Passport) => void }) {
  const [ask, setAsk] = useState<string>(allowed[0]);
  const [address, setAddress] = useState("");
  const [lines, setLines] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (busy) return;
    if (!address.trim()) return setError(messageOf(new ApiError(400, "address_required")));
    setBusy(true);
    setError("");
    try {
      onApplied(await api<Passport>("/api/passport", { body: { action: "apply", ask, address, sewingLines: lines, note } }));
      closeModal();
      toast("Application sent · a moderator will call you");
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title="Apply for verification or audit"
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button type="button" className="btn m" disabled={busy} onClick={send}>
            Send application
          </button>
        </>
      }
    >
      <p className="mut" style={{ marginBottom: 14 }}>
        A moderator will call you on the contacts you left and may visit the factory. The package depends on the status you apply for.
      </p>
      <div className="form">
        <div className="fld">
          <label htmlFor="ap-for">Apply for</label>
          <Select id="ap-for" value={ask} onChange={setAsk} options={allowed.map((a): [string, string] => [a, ASK_LABEL[a]])} />
        </div>
        <div className="fld">
          <label htmlFor="ap-addr">
            Exact production address <em>*</em>
          </label>
          <input className="in" id="ap-addr" value={address} maxLength={200} onChange={(e) => setAddress(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="ap-lines">Sewing lines</label>
          <input className="in" id="ap-lines" type="number" min={0} value={lines} onChange={(e) => setLines(e.target.value)} />
        </div>
        <div className="fld w">
          <label htmlFor="ap-note">Note for the moderator</label>
          <textarea className="in" id="ap-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Shifts, equipment, the best time to call" />
        </div>
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}

const FORM_TITLE: Record<FieldSet, string> = {
  details: "Edit company details",
  about: "About the company",
  capacity: "Production capacity",
  tour: "Virtual tour",
  legal: "Legal passport",
  location: "Location",
};

/** The form of one set of passport fields. Saves a draft; nothing is published until a moderator approves. */
function FieldsDialog({ passport, set, onSaved }: { passport: Passport; set: FieldSet; onSaved: (p: Passport) => void }) {
  const { company, change } = passport;
  const fields = FIELD_SETS[set].map(fieldDef);
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.key, String((change && f.key in change.changes ? change.changes[f.key] : company[f.key]) ?? "")])));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const setVal = (k: CompanyField, v: string) => setVals((s) => ({ ...s, [k]: v }));

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const before = changeCount(passport.change);
      const next = await api<Passport>("/api/passport", { method: "PUT", body: { fields: vals } });
      onSaved(next);
      closeModal();
      toast(next.change ? "Saved. Send the changes for moderation." : before ? "Saved" : "Nothing changed");
    } catch (e) {
      const field = e instanceof ApiError && e.code === "invalid_field" ? fields.find((f) => f.key === e.info.field) : undefined;
      setError(field ? `Check the field: ${field.label}` : messageOf(e));
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title={FORM_TITLE[set]}
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button type="button" className="btn m" disabled={busy} onClick={save}>
            Save changes
          </button>
        </>
      }
    >
      <div className="form">
        {fields.map((f) => {
          const id = "pc-" + f.key;
          return (
            <div key={f.key} className={f.kind === "long" || fields.length === 1 ? "fld w" : "fld"}>
              <label htmlFor={id}>
                {f.label}
                {f.required ? (
                  <>
                    {" "}
                    <em>*</em>
                  </>
                ) : null}
              </label>
              {f.kind === "region" ? (
                <Select id={id} value={vals[f.key]} onChange={(v) => setVal(f.key, v)} placeholder="Not chosen" options={REGION_KEYS.map((k): [string, string] => [k, REG[k][0]])} />
              ) : f.kind === "direction" ? (
                <Select id={id} value={vals[f.key]} onChange={(v) => setVal(f.key, v)} placeholder="Not chosen" options={DIRS.map(([k, name]): [string, string] => [k, name])} />
              ) : f.kind === "long" ? (
                <textarea className="in" id={id} rows={4} maxLength={f.max} value={vals[f.key]} onChange={(e) => setVal(f.key, e.target.value)} />
              ) : (
                <input
                  className="in"
                  id={id}
                  type="text"
                  inputMode={f.kind === "number" ? "numeric" : f.kind === "url" ? "url" : undefined}
                  placeholder={f.kind === "url" ? "https://" : undefined}
                  maxLength={f.kind === "number" ? 12 : f.kind === "url" ? 300 : f.max}
                  value={vals[f.key]}
                  onChange={(e) => setVal(f.key, e.target.value)}
                />
              )}
            </div>
          );
        })}
      </div>
      <FormError text={error} />
      <div className="note i" style={{ marginTop: 12 }}>
        Changes are published after the moderator approves them.
      </div>
    </ModalFrame>
  );
}
