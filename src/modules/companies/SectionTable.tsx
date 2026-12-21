"use client";
/**
 * One list of a manufacturer's passport (equipment, certificates, team, ...):
 * the table, and the add / edit / delete dialogs when it can be edited.
 * What the lists are is defined in @/data/passport (SECTIONS).
 *
 * The list is saved whole: every change calls `onSave(rows)` with the new
 * version. On the manufacturer's page that stores a draft which a moderator
 * approves; nothing here publishes by itself.
 */
import { useRef, useState, type ReactNode } from "react";
import type { PassportChange } from "@/data/backend";
import { IECA_GRADES, IECA_MODULES, type SectionColumn, type SectionDef, type SectionRow } from "@/data/passport";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { Icon, ModalFrame, Pill, Select } from "@/ui";
import { cx, fd, fmt, isoDate } from "@/lib/format";
import { ChangeTag, FormError } from "./real";

/** Saves a new version of the list. Resolves to "" on success, or to the text of the error. */
export type SaveRows = (rows: SectionRow[]) => Promise<string>;

const isNumber = (c: SectionColumn) => c.kind === "number" || c.kind === "percent" || c.kind === "year";

/** A cell as shown in the table. Typed text is not translated; values from fixed lists are. */
function cell(c: SectionColumn, r: SectionRow): ReactNode {
  const v = r[c.key];
  if (v == null || v === "") return "—";
  if (c.kind === "date") return fd(String(v));
  if (c.kind === "select") return String(v);
  if (c.kind === "year") return String(v);
  if (isNumber(c)) return fmt(v);
  return <bdi data-noi18n>{v}</bdi>;
}

/** Certificates: a date in the past is marked. */
const expired = (def: SectionDef, r: SectionRow) => def.key === "certs" && typeof r.until === "string" && r.until !== "" && r.until < isoDate(new Date());

/** `noHead` leaves out the list's title: for a list that is the whole content of a section with that name. */
export function SectionTable({ def, rows, state, onSave, noHead }: { def: SectionDef; rows: SectionRow[]; state?: PassportChange["status"]; onSave?: SaveRows; noHead?: boolean }) {
  const item = def.item.toLowerCase();
  const full = rows.length >= def.maxRows;
  const edit = (i: number) => onSave && openModal(<RowDialog def={def} rows={rows} index={i} onSave={onSave} />);
  const remove = (i: number) => onSave && openModal(<DeleteDialog def={def} rows={rows} index={i} onSave={onSave} />);
  const add =
    onSave && !full ? (
      <button type="button" className="btn s m" onClick={() => edit(-1)}>
        <Icon name="plus" />
        {` Add ${item}`}
      </button>
    ) : null;
  return (
    <div className="card">
      {noHead && !state && !add ? null : (
        <div className="ch" style={noHead && !state ? { justifyContent: "flex-end" } : undefined}>
          {noHead ? (
            state ? (
              <ChangeTag status={state} />
            ) : null
          ) : (
            <h3>
              {def.title}
              {state ? (
                <>
                  {" "}
                  <ChangeTag status={state} />
                </>
              ) : null}
            </h3>
          )}
          {add}
        </div>
      )}
      {rows.length ? (
        <div className="scroll">
          <table className="stack">
            <thead>
              <tr>
                {def.columns.map((c, j) => (
                  <th key={c.key} className={isNumber(c) && j ? "r" : undefined}>
                    {c.label}
                  </th>
                ))}
                {onSave ? (
                  <th className="r">
                    <span className="vh">Actions</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id}>
                  {def.columns.map((c, j) => (
                    <td key={c.key} className={isNumber(c) && j ? "r num" : undefined} data-l={c.label}>
                      {j ? cell(c, r) : <b>{cell(c, r)}</b>}
                      {c.key === "until" && expired(def, r) ? (
                        <>
                          {" "}
                          <Pill tone="no">Expired</Pill>
                        </>
                      ) : null}
                    </td>
                  ))}
                  {onSave ? (
                    <td className="r" style={{ whiteSpace: "nowrap" }}>
                      <button type="button" className="btn s" onClick={() => edit(i)}>
                        Edit
                      </button>{" "}
                      <button type="button" className="btn s r" aria-label="Delete" onClick={() => remove(i)}>
                        <Icon name="x" />
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">
          {def.managed ? "No confirmed certificates yet." : `No ${item} records yet. `}
          {onSave ? (
            <button type="button" className="btn s" onClick={() => edit(-1)}>
              Add the first one
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}

function RowDialog({ def, rows, index, onSave }: { def: SectionDef; rows: SectionRow[]; index: number; onSave: SaveRows }) {
  const row = index > -1 ? rows[index] : undefined;
  const [vals, setVals] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      def.columns.map((c) => {
        const v = row?.[c.key];
        if (c.kind === "select") return [c.key, c.options?.includes(String(v)) ? String(v) : (c.options?.[0] ?? "")];
        return [c.key, v == null ? "" : String(v)];
      })
    )
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  const item = def.item.toLowerCase();
  const set = (k: string, v: string) => setVals((s) => ({ ...s, [k]: v }));

  const save = async () => {
    if (busy) return;
    const key = def.columns[0];
    if (!vals[key.key].trim()) {
      first.current?.focus();
      return setError(`${key.label} is required`);
    }
    const next: SectionRow = { id: row?.id ?? "", ...vals };
    setBusy(true);
    setError("");
    const problem = await onSave(index > -1 ? rows.map((r, i) => (i === index ? next : r)) : [...rows, next]);
    if (problem) {
      setError(problem);
      return setBusy(false);
    }
    closeModal();
    toast(index > -1 ? "Saved" : `${def.item} added`);
  };

  return (
    <ModalFrame
      title={(index > -1 ? "Edit " : "New ") + item}
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button type="button" className="btn m" disabled={busy} onClick={save}>
            {index > -1 ? "Save changes" : "Create"}
          </button>
        </>
      }
    >
      <p className="sm mut" style={{ marginBottom: 12 }}>
        {def.title}
      </p>
      <div className="form">
        {def.columns.map((c, j) => {
          const id = "sr-" + c.key;
          return (
            <div key={c.key} className={cx("fld", def.columns.length % 2 && j === def.columns.length - 1 && "w")}>
              <label htmlFor={id}>
                {c.label}
                {j ? null : (
                  <>
                    {" "}
                    <em>*</em>
                  </>
                )}
              </label>
              {c.kind === "select" ? (
                <Select id={id} value={vals[c.key]} onChange={(v) => set(c.key, v)} options={c.options ?? []} />
              ) : (
                <input
                  ref={j ? undefined : first}
                  className="in"
                  id={id}
                  type={c.kind === "date" ? "date" : isNumber(c) ? "number" : "text"}
                  min={c.kind === "year" ? 1900 : isNumber(c) ? 0 : undefined}
                  max={c.kind === "year" ? 2100 : c.kind === "percent" ? 100 : undefined}
                  step={c.kind === "number" || c.kind === "percent" ? "any" : undefined}
                  maxLength={isNumber(c) || c.kind === "date" ? undefined : (c.max ?? 200)}
                  value={vals[c.key]}
                  onChange={(e) => set(c.key, e.target.value)}
                />
              )}
            </div>
          );
        })}
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}

function DeleteDialog({ def, rows, index, onSave }: { def: SectionDef; rows: SectionRow[]; index: number; onSave: SaveRows }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const name = String(rows[index]?.[def.columns[0].key] ?? "");
  const remove = async () => {
    if (busy) return;
    setBusy(true);
    const problem = await onSave(rows.filter((_, i) => i !== index));
    if (problem) {
      setError(problem);
      return setBusy(false);
    }
    closeModal();
    toast("Deleted");
  };
  return (
    <ModalFrame
      title={"Delete " + def.item.toLowerCase() + "?"}
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button type="button" className="btn r" disabled={busy} onClick={remove}>
            Delete
          </button>
        </>
      }
    >
      <p className="mut">{`“${name}” will be removed from this manufacturer card.`}</p>
      <FormError text={error} />
    </ModalFrame>
  );
}

/* ---------- IECA ---------- */

const GRADE_TONE = (g: string) => (g === "A" ? "ok" : g === "B" ? "wa" : "nt");

/**
 * The IECA assessment: one row per module. The factory fills in availability
 * and volume (`onSave`); a moderator gives the grade (`onGrade`).
 */
export function IecaTable({
  def,
  rows,
  grades,
  state,
  onSave,
  onGrade,
}: {
  def: SectionDef;
  rows: SectionRow[];
  grades: Record<string, string>;
  state?: PassportChange["status"];
  onSave?: SaveRows;
  onGrade?: (letter: string, grade: string) => void;
}) {
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  return (
    <div className="card">
      <div className="ch">
        <div>
          <h3>
            {def.title}
            {state ? (
              <>
                {" "}
                <ChangeTag status={state} />
              </>
            ) : null}
          </h3>
          <p className="sm mut" style={{ marginTop: 4 }}>
            Factory and buyer readiness assessment for international brands and buyers
          </p>
        </div>
        {onSave ? (
          <button type="button" className="btn s" onClick={() => openModal(<IecaDialog def={def} rows={rows} onSave={onSave} />, { wide: true })}>
            <Icon name="edit" /> Edit
          </button>
        ) : null}
      </div>
      <div className="scroll">
        <table className="stack">
          <thead>
            <tr>
              <th>Module</th>
              <th>Module name</th>
              {def.columns.map((c) => (
                <th key={c.key}>{c.label}</th>
              ))}
              <th>Grade</th>
            </tr>
          </thead>
          <tbody>
            {IECA_MODULES.map(([letter, icon, name]) => {
              const grade = grades[letter] ?? "";
              return (
                <tr key={letter}>
                  <td data-l="Module">
                    <span className="ieca" data-noi18n>
                      {letter}
                    </span>
                  </td>
                  <td data-l="Module name">
                    <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <Icon name={icon} />
                      {name}
                    </span>
                  </td>
                  {def.columns.map((c) => (
                    <td key={c.key} data-l={c.label}>
                      {byId[letter]?.[c.key] ? <bdi data-noi18n>{byId[letter][c.key]}</bdi> : "—"}
                    </td>
                  ))}
                  <td data-l="Grade">
                    {onGrade ? (
                      <select className="in ssel" aria-label={`Grade of module ${letter}`} value={grade} onChange={(e) => onGrade(letter, e.target.value)}>
                        <option value="">Not graded</option>
                        {IECA_GRADES.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    ) : grade ? (
                      <Pill tone={GRADE_TONE(grade)}>{grade}</Pill>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function IecaDialog({ def, rows, onSave }: { def: SectionDef; rows: SectionRow[]; onSave: SaveRows }) {
  const [vals, setVals] = useState<Record<string, Record<string, string>>>(() =>
    Object.fromEntries(IECA_MODULES.map(([letter]) => [letter, Object.fromEntries(def.columns.map((c) => [c.key, String(rows.find((r) => r.id === letter)?.[c.key] ?? "")]))]))
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    const problem = await onSave(IECA_MODULES.map(([letter]) => ({ id: letter, ...vals[letter] })));
    if (problem) {
      setError(problem);
      return setBusy(false);
    }
    closeModal();
    toast("Saved");
  };
  return (
    <ModalFrame
      title="IECA assessment"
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
      <p className="sm mut" style={{ marginBottom: 12 }}>
        For each module, say what the factory has and how much it does a day. Leave a module empty if it does not apply. B2Tex gives the grade.
      </p>
      <div className="scroll" style={{ maxHeight: "56vh" }}>
        <table className="stack">
          <thead>
            <tr>
              <th>Module</th>
              {def.columns.map((c) => (
                <th key={c.key}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {IECA_MODULES.map(([letter, , name]) => (
              <tr key={letter}>
                <td data-l="Module">
                  <span className="ieca" data-noi18n>
                    {letter}
                  </span>{" "}
                  <span className="sm">{name}</span>
                </td>
                {def.columns.map((c, j) => (
                  <td key={c.key} data-l={c.label}>
                    <input
                      className="in"
                      style={{ minHeight: 36, fontSize: 14 }}
                      maxLength={200}
                      aria-label={`${c.label}, module ${letter}`}
                      placeholder={j ? "5,000 pcs / day" : "3 lines, 120 machines"}
                      value={vals[letter][c.key]}
                      onChange={(e) => setVals((s) => ({ ...s, [letter]: { ...s[letter], [c.key]: e.target.value } }))}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}

/* ---------- what a moderator is asked to approve ---------- */

const text = (c: SectionColumn, r: SectionRow | undefined) => (r && r[c.key] != null ? String(r[c.key]) : "");

/**
 * A proposed list against the published one: the rows that were added, changed
 * or removed. A changed cell shows the published value struck through.
 */
export function SectionDiff({ def, published, proposed }: { def: SectionDef; published: SectionRow[]; proposed: SectionRow[] }) {
  const before = new Map(published.map((r) => [r.id, r]));
  const after = new Set(proposed.map((r) => r.id));
  const lines: { row: SectionRow; was?: SectionRow; kind: "New" | "Changed" | "Removed" }[] = [];
  for (const r of proposed) {
    const was = before.get(r.id);
    if (!was) lines.push({ row: r, kind: "New" });
    else if (def.columns.some((c) => text(c, was) !== text(c, r))) lines.push({ row: r, was, kind: "Changed" });
  }
  for (const r of published) if (!after.has(r.id)) lines.push({ row: r, kind: "Removed" });
  const moduleName = (id: string) => IECA_MODULES.find((m) => m[0] === id)?.[2] ?? id;

  return (
    <div style={{ marginTop: 14 }}>
      <h3 style={{ fontSize: 15, marginBottom: 8 }}>
        {def.title} <span className="sm mut">{lines.length === 1 ? "· 1 change" : `· ${lines.length} changes`}</span>
      </h3>
      {lines.length ? (
        <div className="scroll">
          <table className="stack">
            <thead>
              <tr>
                <th>Change</th>
                {def.fixed ? <th>Module</th> : null}
                {def.columns.map((c) => (
                  <th key={c.key}>{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.kind + l.row.id}>
                  <td data-l="Change">
                    <Pill tone={l.kind === "New" ? "ok" : l.kind === "Removed" ? "no" : "wa"}>{l.kind}</Pill>
                  </td>
                  {def.fixed ? (
                    <td data-l="Module">
                      <b data-noi18n>{l.row.id}</b> <span className="sm mut">{moduleName(l.row.id)}</span>
                    </td>
                  ) : null}
                  {def.columns.map((c) => {
                    const changed = l.was && text(c, l.was) !== text(c, l.row);
                    return (
                      <td key={c.key} data-l={c.label} style={l.kind === "Removed" ? { textDecoration: "line-through", opacity: 0.7 } : undefined}>
                        {changed ? <b>{cell(c, l.row)}</b> : cell(c, l.row)}
                        {changed ? (
                          <div className="sm mut" style={{ textDecoration: "line-through" }}>
                            {cell(c, l.was!)}
                          </div>
                        ) : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="sm mut">Only the order of the rows changed.</p>
      )}
    </div>
  );
}
