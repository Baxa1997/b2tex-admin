"use client";
/**
 * Dialogs of production tracking. The factory: the report of a stage, the
 * plan, a lot's name and split, lays and bundles, the answer to a discrepancy.
 * The buyer: a discrepancy, the rating of a completed order. B2Tex staff: a note
 * or a decision on a discrepancy, the plan, cancelling an order.
 *
 * Dialogs render in the shell's modal host, outside the page: each gets an
 * `act` that sends the change and resolves to "" or to what went wrong.
 */
import { useState, type ReactNode } from "react";
import { ORDER_RULES, RATING_NEEDS_COMMENT, RATING_TEXT, STAGES, STAGE_COUNT, STAGE_FIELDS, today, type Lay, type Lot, type StageReport } from "@/data/orders";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { fd } from "@/lib/format";
import { Icon, ModalFrame, Select } from "@/ui";
import { FormError } from "@/modules/companies/real";
import { pcs } from "./visuals";

/** Sends a change. Resolves to "" or to the text of what went wrong. */
export type Act = (body: Record<string, unknown>) => Promise<string>;

/** The Cancel and Save buttons of a dialog, and the state of sending. */
function useSend(act: Act, done: string) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (body: Record<string, unknown>) => {
    if (busy) return;
    setBusy(true);
    const problem = await act(body);
    if (problem) {
      setError(problem);
      return setBusy(false);
    }
    closeModal();
    toast(done);
  };
  return { error, setError, busy, send };
}

const Footer = ({ label, busy, onSave, tone = "m" }: { label: string; busy: boolean; onSave: () => void; tone?: "m" | "r" }) => (
  <>
    <button type="button" className="btn" onClick={closeModal}>
      Cancel
    </button>
    <button type="button" className={`btn ${tone}`} disabled={busy} onClick={onSave}>
      {label}
    </button>
  </>
);

function Fld({ id, label, wide, children }: { id: string; label: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? "fld w" : "fld"}>
      <label htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}

/* ---------- the report of a stage ---------- */

function ReportDialog({ stage, report, act }: { stage: number; report: StageReport; act: Act }) {
  const [data, setData] = useState<Record<string, string>>(() => ({ ...report.data }));
  const [note, setNote] = useState(report.note);
  const { error, busy, send } = useSend(act, "Report saved · the buyer sees it once you close the stage");
  const set = (key: string) => (v: string) => setData((d) => ({ ...d, [key]: v }));

  return (
    <ModalFrame
      title={
        <>
          {"Report"}
          {" · "}
          {STAGES[stage]}
        </>
      }
      footer={<Footer label="Save" busy={busy} onSave={() => send({ action: "report", stage, data, note })} />}
    >
      <div className="form">
        {STAGE_FIELDS[stage].map((f) => (
          <Fld key={f.key} id={`rp-${f.key}`} label={f.label}>
            {f.kind === "select" ? (
              <Select id={`rp-${f.key}`} value={data[f.key] ?? ""} onChange={set(f.key)} options={[["", "Not set"], ...(f.options ?? []).map((o): [string, string] => [o, o])]} />
            ) : (
              <input
                className="in"
                id={`rp-${f.key}`}
                type={f.kind === "date" ? "date" : "text"}
                inputMode={f.kind === "number" ? "numeric" : f.kind === "decimal" ? "decimal" : undefined}
                maxLength={ORDER_RULES.valueMax}
                value={data[f.key] ?? ""}
                onChange={(e) => set(f.key)(e.target.value)}
              />
            )}
          </Fld>
        ))}
        <Fld id="rp-note" label="Notes" wide>
          <textarea className="in" id="rp-note" rows={3} maxLength={ORDER_RULES.noteMax} value={note} onChange={(e) => setNote(e.target.value)} />
        </Fld>
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        Photos and documents are attached on the stage itself, below the report.
      </p>
      <FormError text={error} />
    </ModalFrame>
  );
}

/* ---------- the plan ---------- */

function PlanDialog({ lot, stage: first, act, staff }: { lot: Lot; stage: number; act: Act; staff?: boolean }) {
  const open = STAGES.map((_, i) => i).filter((i) => i >= lot.stage);
  const [stage, setStage] = useState(String(open.includes(first) ? first : open[0]));
  const [date, setDate] = useState(lot.plan[open.includes(first) ? first : open[0]] ?? "");
  const [reason, setReason] = useState("");
  const { error, busy, send } = useSend(act, "Plan changed");

  return (
    <ModalFrame title="Change the plan" footer={<Footer label="Save" busy={busy} onSave={() => send({ action: "plan", stage: Number(stage), date, reason })} />}>
      <div className="form">
        <Fld id="pl-s" label="Stage">
          <Select
            id="pl-s"
            value={stage}
            onChange={(v) => {
              setStage(v);
              setDate(lot.plan[Number(v)] ?? "");
            }}
            options={open.map((i): [string, string] => [String(i), STAGES[i]])}
          />
        </Fld>
        <Fld id="pl-d" label="Planned end">
          <input className="in" id="pl-d" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Fld>
        <Fld
          id="pl-r"
          wide
          label={
            <>
              Reason <em>*</em> {staff ? "(the buyer and the factory will see it)" : "(the buyer will see it)"}
            </>
          }
        >
          <input className="in" id="pl-r" maxLength={ORDER_RULES.reasonMax} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Fld>
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        {`Planned now: ${fd(lot.plan[Number(stage)])}`}
        {". "}
        {"The stages after it move by the same number of days."}
      </p>
      <FormError text={error} />
    </ModalFrame>
  );
}

/* ---------- a lot at the contract stage ---------- */

function LotFields({ v, set }: { v: { name: string; article: string; colours: string }; set: (k: "name" | "article" | "colours", value: string) => void }) {
  return (
    <>
      <Fld id="lt-n" label="Lot name" wide>
        <input className="in" id="lt-n" maxLength={120} value={v.name} onChange={(e) => set("name", e.target.value)} />
      </Fld>
      <Fld id="lt-a" label="Article no.">
        <input className="in" id="lt-a" maxLength={60} value={v.article} onChange={(e) => set("article", e.target.value)} />
      </Fld>
      <Fld id="lt-c" label="Colours">
        <input className="in" id="lt-c" maxLength={120} value={v.colours} onChange={(e) => set("colours", e.target.value)} />
      </Fld>
    </>
  );
}

function EditLotDialog({ lot, act }: { lot: Lot; act: Act }) {
  const [v, setV] = useState({ name: lot.name, article: lot.article, colours: lot.colours });
  const { error, busy, send } = useSend(act, "Saved");
  return (
    <ModalFrame title="Edit lot" footer={<Footer label="Save" busy={busy} onSave={() => send({ action: "edit", ...v })} />}>
      <div className="form">
        <LotFields v={v} set={(k, value) => setV((x) => ({ ...x, [k]: value }))} />
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        The quantity and the price are as agreed in the tender and cannot be changed here.
      </p>
      <FormError text={error} />
    </ModalFrame>
  );
}

function SplitLotDialog({ lot, act }: { lot: Lot; act: Act }) {
  const [v, setV] = useState({ name: lot.name, article: "", colours: "" });
  const [quantity, setQuantity] = useState("");
  const { error, busy, send } = useSend(act, "Lot split · the new lot is in the order");
  return (
    <ModalFrame title="Split lot" footer={<Footer label="Split lot" busy={busy} onSave={() => send({ action: "split", quantity, ...v })} />}>
      <p className="mut" style={{ marginBottom: 12 }}>
        Move part of the pieces into a new lot, for another colour or article that you track on its own. The price, the plan and the order’s total stay the same.
      </p>
      <div className="form">
        <Fld id="sp-q" label={`Pieces for the new lot (of ${pcs(lot.quantity)})`} wide>
          <input className="in" id="sp-q" inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </Fld>
        <LotFields v={v} set={(k, value) => setV((x) => ({ ...x, [k]: value }))} />
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}

/* ---------- cutting: lays and bundles ---------- */

function AddLayDialog({ no, colours, act }: { no: number; colours: string; act: Act }) {
  const [f, setF] = useState({ date: today(), batch: "", colour: colours.split(",")[0]?.trim() ?? "", width: "", length: "", layers: "", fabricKg: "", waste: "" });
  const [sizes, setSizes] = useState<[string, string][]>([
    ["S", ""],
    ["M", ""],
    ["L", ""],
    ["XL", ""],
  ]);
  const { error, busy, send } = useSend(act, "Lay saved · split it into bundles next");
  const up = (k: keyof typeof f) => (value: string) => setF((x) => ({ ...x, [k]: value }));
  const total = sizes.reduce((a, s) => a + (Number(s[1]) || 0), 0);
  const text = (k: keyof typeof f, label: string, max: number, numeric?: boolean) => (
    <Fld id={`ly-${k}`} label={label}>
      <input className="in" id={`ly-${k}`} maxLength={max} inputMode={numeric ? "decimal" : undefined} value={f[k]} onChange={(e) => up(k)(e.target.value)} />
    </Fld>
  );

  return (
    <ModalFrame title={`Add lay · №${no}`} footer={<Footer label="Save lay" busy={busy} onSave={() => send({ action: "lay_add", ...f, sizes })} />}>
      <p className="sm mut" style={{ marginBottom: 12 }}>
        Enter the lay, split it into bundles, then confirm it: the buyer sees a lay once it is confirmed.
      </p>
      <div className="form">
        <Fld id="ly-date" label="Date">
          <input className="in" id="ly-date" type="date" value={f.date} onChange={(e) => up("date")(e.target.value)} />
        </Fld>
        {text("batch", "Fabric batch", 60)}
        {text("colour", "Colour", 60)}
        {text("fabricKg", "Fabric weight, kg", 12, true)}
        {text("layers", "Layers", 6, true)}
        {text("waste", "Waste, %", 6, true)}
        {text("width", "Width", 40)}
        {text("length", "Length", 40)}
      </div>
      <h4 className="oth">Pieces by size</h4>
      <div className="form">
        {sizes.map(([size, count], i) => (
          <div key={i} className="fld" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <input className="in" aria-label="Size" placeholder="Size" maxLength={12} value={size} onChange={(e) => setSizes((s) => s.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} />
            <input className="in" aria-label="Pieces" placeholder="Pieces" inputMode="numeric" maxLength={7} value={count} onChange={(e) => setSizes((s) => s.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} />
          </div>
        ))}
      </div>
      <div className="acts" style={{ marginTop: 10, alignItems: "center" }}>
        {sizes.length < ORDER_RULES.maxSizes ? (
          <button type="button" className="btn s" onClick={() => setSizes((s) => [...s, ["", ""]])}>
            Add size
          </button>
        ) : null}
        <span className="sm mut">{`Total: ${pcs(total)}`}</span>
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}

function BundlesDialog({ lay, act }: { lay: Lay; act: Act }) {
  const [per, setPer] = useState("50");
  const [masters, setMasters] = useState<Record<string, string>>(() => Object.fromEntries(lay.sizes.map(([s]) => [s, lay.bundles.find((b) => b.size === s)?.master ?? ""])));
  const { error, busy, send } = useSend(act, "Bundles formed · check the lay and confirm it");
  const count = lay.sizes.reduce((a, s) => a + Math.ceil(s[1] / Math.max(1, Number(per) || 1)), 0);

  return (
    <ModalFrame title={`Form bundles · №${lay.no}`} footer={<Footer label="Form bundles" busy={busy} onSave={() => send({ action: "lay_bundles", lay: lay.id, per, masters })} />}>
      <p className="sm mut" style={{ marginBottom: 12 }}>
        Each size is split into bundles of the same number of pieces. Name the sewing master who receives each size.
      </p>
      <div className="form">
        <Fld id="bd-q" label="Pieces per bundle" wide>
          <input className="in" id="bd-q" inputMode="numeric" maxLength={6} value={per} onChange={(e) => setPer(e.target.value)} />
        </Fld>
        {lay.sizes.map(([size, n]) => (
          <Fld
            key={size}
            id={`bd-${size}`}
            label={
              <>
                {"Master for size "}
                <bdi data-noi18n>{size}</bdi>
                {" · "}
                {pcs(n)}
              </>
            }
          >
            <input className="in" id={`bd-${size}`} maxLength={80} value={masters[size] ?? ""} onChange={(e) => setMasters((m) => ({ ...m, [size]: e.target.value }))} />
          </Fld>
        ))}
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>{`This makes ${count} bundles.`}</p>
      <FormError text={error} />
    </ModalFrame>
  );
}

/* ---------- words: a discrepancy, its answer, a reason ---------- */

function WordsDialog({
  title,
  label,
  about,
  placeholder,
  button,
  tone,
  done,
  max,
  body,
  act,
  initial,
}: {
  title: ReactNode;
  label: ReactNode;
  about?: string;
  placeholder?: string;
  button: string;
  tone?: "m" | "r";
  done: string;
  max: number;
  /** The change to send, with the words typed. */
  body: (words: string) => Record<string, unknown>;
  act: Act;
  /** What was written before, to change it. */
  initial?: string;
}) {
  const [words, setWords] = useState(initial ?? "");
  const { error, busy, send } = useSend(act, done);
  return (
    <ModalFrame title={title} footer={<Footer label={button} tone={tone} busy={busy} onSave={() => send(body(words))} />}>
      {about ? (
        <p className="mut" style={{ marginBottom: 12 }}>
          {about}
        </p>
      ) : null}
      <div className="fld">
        <label htmlFor="wd-t">{label}</label>
        <textarea className="in" id="wd-t" rows={3} maxLength={max} placeholder={placeholder} value={words} onChange={(e) => setWords(e.target.value)} />
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}

const stageTitle = (first: string, stage: number) => (
  <>
    {first}
    {" · "}
    {STAGES[stage]}
  </>
);

/* ---------- openers ---------- */

export const openReport = (stage: number, report: StageReport, act: Act) => openModal(<ReportDialog stage={stage} report={report} act={act} />, { wide: true });
export const openPlan = (lot: Lot, stage: number, act: Act, staff = false) => (lot.stage < STAGE_COUNT ? openModal(<PlanDialog lot={lot} stage={stage} act={act} staff={staff} />) : undefined);
export const openEditLot = (lot: Lot, act: Act) => openModal(<EditLotDialog lot={lot} act={act} />);
export const openSplitLot = (lot: Lot, act: Act) => openModal(<SplitLotDialog lot={lot} act={act} />);
export const openAddLay = (no: number, colours: string, act: Act) => openModal(<AddLayDialog no={no} colours={colours} act={act} />, { wide: true });
export const openBundles = (lay: Lay, act: Act) => openModal(<BundlesDialog lay={lay} act={act} />);

export const openDiscrepancy = (stage: number, act: Act) =>
  openModal(
    <WordsDialog
      title={stageTitle("Raise discrepancy", stage)}
      label="What does not match?"
      placeholder="For example: bundle 14 has 46 pcs instead of 50"
      button="Send to factory"
      tone="r"
      done="Discrepancy sent to the factory and B2Tex"
      max={ORDER_RULES.textMax}
      body={(text) => ({ action: "discrepancy", stage, text })}
      act={act}
    />
  );

export const openAnswer = (stage: number, act: Act) =>
  openModal(
    <WordsDialog
      title={stageTitle("Answer the discrepancy", stage)}
      label="Your answer to the buyer"
      button="Send answer"
      done="Answer sent to the buyer"
      max={ORDER_RULES.textMax}
      body={(text) => ({ action: "answer", stage, text })}
      act={act}
    />
  );

/** B2Tex staff write to both sides on an open discrepancy. `current`: the note written before. */
export const openMediate = (stage: number, act: Act, current = "") =>
  openModal(
    <WordsDialog
      title={stageTitle("Write to both sides", stage)}
      label="B2Tex’s note"
      about="The buyer and the factory both read this note. Say what you found out and what you ask each side to do. The discrepancy stays open."
      button="Send to both sides"
      done="Note sent to the buyer and the factory"
      max={ORDER_RULES.textMax}
      initial={current}
      body={(text) => ({ action: "mediate", stage, text })}
      act={act}
    />
  );

/** B2Tex staff settle an open discrepancy with a decision. */
export const openSettle = (stage: number, act: Act, current = "") =>
  openModal(
    <WordsDialog
      title={stageTitle("Settle the discrepancy", stage)}
      label={
        <>
          B2Tex’s decision <em>*</em> (the buyer and the factory will see it)
        </>
      }
      about="This closes the discrepancy for both sides. Settle it once you have talked to the buyer and the factory."
      button="Settle the discrepancy"
      done="Discrepancy settled"
      max={ORDER_RULES.textMax}
      initial={current}
      body={(text) => ({ action: "settle", stage, text })}
      act={act}
    />
  );

/* ---------- the buyer's rating ---------- */

/** Five stars; `value` of them filled. With `onPick`, a star is a button. */
export function Stars({ value, onPick }: { value: number; onPick?: (n: number) => void }) {
  return (
    <span className={onPick ? "strs pick" : "strs"} role={onPick ? "radiogroup" : "img"} aria-label={`${value} / 5`}>
      {[1, 2, 3, 4, 5].map((n) =>
        onPick ? (
          <button key={n} type="button" role="radio" aria-checked={n === value} aria-label={`${n} / 5`} className={n <= value ? "on" : undefined} onClick={() => onPick(n)}>
            <Icon name="star" />
          </button>
        ) : (
          <i key={n} className={n <= value ? "on" : undefined}>
            <Icon name="star" />
          </i>
        )
      )}
    </span>
  );
}

function RateDialog({ act }: { act: Act }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const { error, setError, busy, send } = useSend(act, "Thank you · your rating is sent");
  const needs = stars > 0 && stars <= RATING_NEEDS_COMMENT;
  return (
    <ModalFrame title="Rate the order" footer={<Footer label="Send rating" busy={busy} onSave={() => (stars ? send({ action: "rate", stars, comment }) : setError("Choose from 1 to 5 stars."))} />}>
      <p className="mut" style={{ marginBottom: 12 }}>
        How did this order go? The factory and B2Tex read your rating; other buyers see only the factory’s average.
      </p>
      <div className="fld">
        <label>Your rating</label>
        <div className="ratepick">
          <Stars value={stars} onPick={setStars} />
          <b>{stars ? RATING_TEXT[stars] : "Not chosen"}</b>
        </div>
      </div>
      <div className="fld" style={{ marginTop: 12 }}>
        <label htmlFor="rt-c">{needs ? "What went wrong? (required)" : "Comment"}</label>
        <textarea className="in" id="rt-c" rows={3} maxLength={ORDER_RULES.textMax} placeholder="Quality, deadlines, communication" value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        A rating is given once and cannot be changed later.
      </p>
      <FormError text={error} />
    </ModalFrame>
  );
}

export const openRate = (act: Act) => openModal(<RateDialog act={act} />);

export const openCancelOrder = (act: Act) =>
  openModal(
    <WordsDialog
      title="Cancel order"
      label={
        <>
          Reason <em>*</em> (the buyer and the factory will see it)
        </>
      }
      about="Nothing more can be written to a cancelled order. This cannot be undone."
      button="Cancel order"
      tone="r"
      done="Order cancelled"
      max={ORDER_RULES.reasonMax}
      body={(reason) => ({ action: "cancel", reason })}
      act={act}
    />
  );
