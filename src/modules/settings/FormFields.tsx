"use client";
/** Record form of the settings tables (the prototype's crudForm + fldHtml). */
import type { ChangeEvent } from "react";
import type { FormField } from "./types";

export type FormValues = Record<string, string>;

/** Initial values; a select keeps its value only when it is one of its options (else "—"). */
export function initValues(F: FormField[], r: Record<string, unknown>): FormValues {
  const out: FormValues = {};
  for (const f of F) {
    const v = r[f.k] == null ? "" : String(r[f.k]);
    out[f.k] = f.t === "select" ? (f.o.includes(v) ? v : f.req ? (f.o[0] ?? "") : "") : v;
  }
  return out;
}

/** Values as a record: number fields become numbers unless empty. */
export function readValues(F: FormField[], v: FormValues): Record<string, string | number> {
  const o: Record<string, string | number> = {};
  for (const f of F) {
    const x = v[f.k] ?? "";
    o[f.k] = f.t === "number" && x !== "" ? +x : x;
  }
  return o;
}

/** Moves focus to a form control by id (validation errors). */
export const focusField = (id: string) => document.getElementById(id)?.focus();

export function FormFields({ fields, values, onChange, pre }: { fields: FormField[]; values: FormValues; onChange: (k: string, v: string) => void; pre: string }) {
  return (
    <div className="form">
      {fields.map((f, j) => {
        const id = `${pre}-${f.k}`;
        const v = values[f.k] ?? "";
        const set = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => onChange(f.k, e.target.value);
        return (
          <div key={f.k} className={f.t === "area" || (fields.length % 2 === 1 && j === fields.length - 1) ? "fld w" : "fld"}>
            <label htmlFor={id}>
              {f.n}
              {f.req ? (
                <>
                  {" "}
                  <em>*</em>
                </>
              ) : null}
            </label>
            {f.t === "select" ? (
              <select className="in" id={id} value={v} onChange={set}>
                {f.req ? null : <option value="">—</option>}
                {f.o.map((o, i) => (
                  <option key={i} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : f.t === "area" ? (
              <textarea className="in" id={id} rows={4} value={v} onChange={set} />
            ) : (
              <input className="in" id={id} type={f.t === "number" ? "number" : f.t === "date" ? "date" : f.t === "url" ? "url" : "text"} value={v} onChange={set} />
            )}
          </div>
        );
      })}
    </div>
  );
}
