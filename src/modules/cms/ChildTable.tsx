"use client";
/**
 * Child table card of a record (the prototype's mrTable / mrEdit / mrSave /
 * mrDel / mrDelOk): products of a merchant, contacts of a logistics company, …
 *
 *   <ChildTable recordId={x.id} table="mcat" />
 *   <ChildTable recordId={x.id} table="mprod" filter={(r) => r.cat === cat} />
 *
 * The schema defaults to the shared registry (data/seed/MRS.json). Rows live
 * in core/store/records. The buttons keep data-act="mrEdit"/"mrDel" because
 * the stylesheet hides them in read-only cards (.bro).
 */
import { useState } from "react";
import type { CmsRelSchema } from "@/core/store/cms";
import { useChildRows, type Row } from "@/core/store/records";
import { closeModal, openModal, toast } from "@/core/store/ui";
import MRS_SEED from "@/data/seed/MRS.json";
import { Icon, ModalFrame, Pill } from "@/ui";
import { cx, fd } from "@/lib/format";
import { deleteChildRow, saveChildRow } from "./actions";
import { recordName, str } from "./helpers";

/** Registry of child table schemas by table key (the prototype's MRS). */
export const REL_SCHEMAS = MRS_SEED as unknown as Record<string, CmsRelSchema>;

type RelField = CmsRelSchema["f"][number];

/** Cell value of a child row (the prototype's mrv). */
function mrv(F: RelField, r: Row) {
  if (F[2] === "date") return fd(str(r[F[0]]));
  if (F[2] === "select" && F[0] === "st") {
    const st = str(r.st);
    return <Pill tone={st === "Confirmed" ? "ok" : st === "Expired" ? "no" : "wa"}>{st}</Pill>;
  }
  return str(r[F[0]] ?? "—");
}

export function ChildTable({
  recordId,
  table,
  schema,
  filter,
  noHead,
}: {
  recordId: string;
  table: string;
  schema?: CmsRelSchema;
  /** Shows only matching rows (row indexes stay those of the full table). */
  filter?: (r: Row) => boolean;
  /** Leaves out the table's title: for a table that is a tab of its own, named by the tab. */
  noHead?: boolean;
}) {
  const M = schema || REL_SCHEMAS[table];
  const rows = useChildRows(recordId, table);
  if (!M) return null;
  const edit = (i: number) => openModal(<ChildRowDialog recordId={recordId} table={table} schema={M} index={i} />);
  const del = (i: number) => openModal(<ChildDeleteDialog recordId={recordId} table={table} schema={M} index={i} />);
  const label = M.l.toLowerCase();
  const shown = rows.map((r, i) => [r, i] as const).filter(([r]) => !filter || filter(r));
  return (
    <div className="card">
      <div className="ch" style={noHead ? { justifyContent: "flex-end" } : undefined}>
        {noHead ? null : <h3>{M.t}</h3>}
        <button className="btn s m" type="button" data-act="mrEdit" onClick={() => edit(-1)}>
          <Icon name="plus" /> {`Add ${label}`}
        </button>
      </div>
      {rows.length ? (
        <div className="scroll">
          <table className="stack">
            <thead>
              <tr>
                {M.f.map((F, j) => (
                  <th key={F[0]} className={F[2] === "number" && j ? "r" : ""}>
                    {F[1]}
                  </th>
                ))}
                <th className="r">
                  <span className="vh">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map(([r, i]) => (
                <tr key={i}>
                  {M.f.map((F, j) => (
                    <td key={F[0]} className={F[2] === "number" && j ? "r num" : ""} data-l={F[1]}>
                      {j ? mrv(F, r) : <b>{mrv(F, r)}</b>}
                    </td>
                  ))}
                  <td className="r" style={{ whiteSpace: "nowrap" }}>
                    <button className="btn s" type="button" data-act="mrEdit" onClick={() => edit(i)}>
                      Edit
                    </button>{" "}
                    <button className="btn s r" type="button" data-act="mrDel" aria-label="Delete" onClick={() => del(i)}>
                      <Icon name="x" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">
          {`No ${label} records yet.`}{" "}
          <button className="btn s" type="button" data-act="mrEdit" onClick={() => edit(-1)}>
            Add the first one
          </button>
        </div>
      )}
    </div>
  );
}

/** Add / edit a child row (the prototype's mrEdit + mrSave). */
function ChildRowDialog({ recordId, table, schema: M, index }: { recordId: string; table: string; schema: CmsRelSchema; index: number }) {
  const row = useChildRows(recordId, table)[index];
  const [vals, setVals] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      M.f.map((F) => {
        const v = index > -1 && row ? str(row[F[0]]) : "";
        // A select shows its first option when nothing matches, like the browser did.
        return [F[0], F[2] === "select" && F[3] && !F[3].includes(v) ? F[3][0] ?? "" : v];
      })
    )
  );
  const first = M.f[0];
  const set = (k: string, v: string) => setVals((s) => ({ ...s, [k]: v }));

  const save = () => {
    const o: Row = {};
    for (const F of M.f) {
      const v = vals[F[0]] ?? "";
      o[F[0]] = F[2] === "number" && v !== "" ? +v : v;
    }
    if (!str(o[first[0]]).trim()) {
      document.getElementById("mf-" + first[0])?.focus();
      toast(`${first[1]} is required`);
      return;
    }
    saveChildRow(recordId, table, M, index, o);
    closeModal();
    toast(index > -1 ? "Saved" : `${M.l} added`);
  };

  return (
    <ModalFrame
      title={`${index > -1 ? "Edit" : "New"} ${M.l.toLowerCase()}`}
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" onClick={save}>
            {index > -1 ? "Save changes" : "Create"}
          </button>
        </>
      }
    >
      <p className="sm mut" style={{ marginBottom: 12 }}>
        {`${recordName(recordId)} · ${M.t}`}
      </p>
      <div className="form">
        {M.f.map((F, j) => (
          <div key={F[0]} className={cx("fld", M.f.length % 2 && j === M.f.length - 1 && "w")}>
            <label htmlFor={"mf-" + F[0]}>
              {F[1]}
              {j ? null : (
                <>
                  {" "}
                  <em>*</em>
                </>
              )}
            </label>
            {F[2] === "select" ? (
              <select className="in" id={"mf-" + F[0]} value={vals[F[0]]} onChange={(e) => set(F[0], e.target.value)}>
                {(F[3] || []).map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : (
              <input className="in" id={"mf-" + F[0]} type={F[2] || "text"} value={vals[F[0]]} onChange={(e) => set(F[0], e.target.value)} />
            )}
          </div>
        ))}
      </div>
    </ModalFrame>
  );
}

/** Delete confirmation of a child row (the prototype's mrDel + mrDelOk). */
function ChildDeleteDialog({ recordId, table, schema: M, index }: { recordId: string; table: string; schema: CmsRelSchema; index: number }) {
  const row = useChildRows(recordId, table)[index];
  const ok = () => {
    deleteChildRow(recordId, table, index);
    closeModal();
    toast("Deleted");
  };
  return (
    <ModalFrame
      title={`Delete ${M.l.toLowerCase()}?`}
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn r" type="button" onClick={ok}>
            Delete
          </button>
        </>
      }
    >
      <p className="mut">{`“${str(row?.[M.f[0][0]])}” will be removed from this manufacturer card.`}</p>
    </ModalFrame>
  );
}
