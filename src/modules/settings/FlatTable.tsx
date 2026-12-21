"use client";
/** Flat settings table with create / edit / delete (the prototype's crud, crudSave, crudDel, crudDelOk). */
import { useMemo, useState } from "react";
import { useSettings, type SettingsRow } from "@/core/store/settings";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { ModalFrame } from "@/ui";
import { cellOf, fieldsOf, formFields } from "./tables";
import { FormFields, focusField, initValues, readValues } from "./FormFields";
import { deleteRow, saveRow } from "./store";

export function FlatTable({ m, rows, q }: { m: string; rows: SettingsRow[]; q: string }) {
  const M = useSettings((s) => s.tables[m]);
  const F = fieldsOf(M);
  const list = rows.map((r, i) => [r, i] as const).filter(([r]) => !q || Object.values(r).join(" ").toLowerCase().includes(q));
  return (
    <div className="card p0">
      <div className="scroll">
        <table className="stack">
          <thead>
            <tr>
              {F.map((f) => (
                <th key={f[0]}>{f[1]}</th>
              ))}
              {M.ro ? null : (
                <th className="r">
                  <span className="vh">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {list.length ? (
              list.map(([r, i]) => (
                <tr key={i}>
                  {F.map((f) => (
                    <td key={f[0]} data-l={f[1]}>
                      {cellOf(m, F, f, r)}
                    </td>
                  ))}
                  {M.ro ? null : (
                    <td className="r" data-l="Actions">
                      <div className="acts" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
                        <button className="btn s" type="button" onClick={() => openCrud(m, i)}>
                          Edit
                        </button>
                        <button className="btn s r" type="button" onClick={() => openCrudDelete(m, i)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={F.length + 1} className="empty" data-l="">
                  No records
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Opens the create (i = -1) or edit form of a flat table row. */
export function openCrud(m: string, i: number) {
  const M = useSettings.getState().tables[m];
  openModal(<CrudDialog m={m} i={i} />, { wide: fieldsOf(M).length > 6 });
}

function CrudDialog({ m, i }: { m: string; i: number }) {
  const tables = useSettings((s) => s.tables);
  const M = tables[m];
  const F = useMemo(() => formFields(m, fieldsOf(M), tables, true), [m, M, tables]);
  const [vals, setVals] = useState(() => initValues(F, i > -1 ? M.r[i] || {} : {}));

  const save = () => {
    const o = readValues(F, vals);
    const first = F[0];
    if (!String(o[first.k]).trim()) {
      focusField(`cf-${first.k}`);
      toast(`${first.n} is required`);
      return;
    }
    saveRow(m, i, o);
    closeModal();
    toast(i > -1 ? "Saved" : "Created");
  };

  return (
    <ModalFrame
      title={`${i > -1 ? "Edit · " : "New · "}${M.l}`}
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" onClick={save}>
            Save
          </button>
        </>
      }
    >
      <FormFields fields={F} values={vals} onChange={(k, v) => setVals((s) => ({ ...s, [k]: v }))} pre="cf" />
    </ModalFrame>
  );
}

function openCrudDelete(m: string, i: number) {
  openModal(<CrudDeleteDialog m={m} i={i} />);
}

function CrudDeleteDialog({ m, i }: { m: string; i: number }) {
  const M = useSettings((s) => s.tables[m]);
  const [name] = useState(() => String(M.r[i]?.[fieldsOf(M)[0][0]] ?? ""));
  return (
    <ModalFrame
      title="Delete record?"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button
            className="btn r"
            type="button"
            onClick={() => {
              deleteRow(m, i);
              closeModal();
              toast("Deleted");
            }}
          >
            Delete
          </button>
        </>
      }
    >
      <p className="mut">{`“${name}” will be removed from ${M.l}.`}</p>
    </ModalFrame>
  );
}
