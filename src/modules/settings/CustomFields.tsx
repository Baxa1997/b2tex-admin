"use client";
/**
 * Settings → Content → Custom fields (the prototype's cfPage, cfEdit, cfSave,
 * cfDel, cfDelOk): fields of the CMS tables per entity. Protected (core)
 * fields come from CMS_MODELS and can only be renamed and shown/hidden in the
 * table; custom field definitions live in the cms store (useCms().fields).
 */
import { useState } from "react";
import { CMS_MODELS, useCms, type CmsField, type CmsKey, type CustomField } from "@/core/store/cms";
import { closeModal, openModal, toast, useTab } from "@/core/store/ui";
import { Icon, ModalFrame } from "@/ui";
import { ADMIN_FACTORIES } from "@/data/reference";
import { sl } from "@/lib/format";
import { focusField } from "./FormFields";
import { EditIcon } from "./icons";
import { deleteCustomField, saveCoreField, saveCustomField, useSettingsPage } from "./store";
import type { FieldRow } from "./types";

/** Entities with custom fields: CMS key and tab label. */
const CFE: [CmsKey, string][] = [
  ["logi", "Logistics"],
  ["hunt", "TexHunter"],
];

/** Field types: [technical type, description, icon]. */
const FT: Record<string, [string, string, string]> = {
  text: ["varchar", "Text value", "T"],
  number: ["number", "Numeric value", "#"],
  date: ["date", "Date", "▦"],
  select: ["dropdown", "List of options", "≡"],
  area: ["text", "Long text", "¶"],
  url: ["url", "Link", "↗"],
};
const ft = (t: string) => FT[t] || FT.text;

const EMPTY: CustomField[] = [];

/** Options of a protected select field; holder / company lists are the admin factories (the prototype's AFAC). */
const coreOptions = (f: CmsField) => f[3] ?? (f[2] === "select" && (f[0] === "holder" || f[0] === "co") ? ADMIN_FACTORIES.map((x) => x.name) : null);

/** Protected fields of a CMS model (the prototype's cfCore). */
const coreRows = (k: CmsKey): FieldRow[] =>
  CMS_MODELS[k].f.map((f, i) => ({ core: true, ref: "c" + i, n: f[1], k: f[0], t: f[2] || "text", o: coreOptions(f), req: !!f[5], tbl: !!f[4] }));

const customRows = (list: CustomField[]): FieldRow[] =>
  list.map((c, i) => ({ core: false, ref: String(i), n: c.n, k: c.k, t: c.t, o: c.o, req: c.req === "Yes", tbl: c.tbl === "Yes" }));

/** Type chips of a field (the prototype's tchips). */
function TypeChips({ f }: { f: FieldRow }) {
  if (f.t !== "select") return <span className="tchip">{ft(f.t)[0]}</span>;
  const n = (
    Array.isArray(f.o)
      ? f.o
      : String(f.o || "")
          .split(",")
          .filter((x) => x.trim())
  ).length;
  return (
    <>
      <span className="tchip">Dropdown</span>
      <span className="tchip o">Single select</span>
      <span className="tchip o">{`${n} options`}</span>
    </>
  );
}

export function CustomFields() {
  const [k, setK] = useTab(
    "set-cfe",
    "logi",
    CFE.map((e) => e[0])
  ) as [CmsKey, (v: string) => void];
  const list = useCms((s) => s.fields[k]) ?? EMPTY;
  const records = useCms((s) => s.items[k]?.length ?? 0);
  useSettingsPage((s) => s.schemaRev); // re-render after a protected field changes
  const rows = [...coreRows(k), ...customRows(list)];
  const label = CFE.find((e) => e[0] === k)?.[1] ?? k;

  return (
    <>
      <div className="lbar" style={{ marginBottom: 14 }}>
        <button className="btn" type="button" onClick={() => toast("Schema refreshed")}>
          <Icon name="route" /> Refresh
        </button>
      </div>
      <div className="etabs" role="tablist">
        {CFE.map(([e, l]) => (
          <button key={e} type="button" role="tab" aria-selected={e === k} className={e === k ? "etab on" : "etab"} onClick={() => setK(e)}>
            <b>{l}</b>
            <span data-noi18n>{e}</span>
          </button>
        ))}
      </div>
      <div className="card p0" style={{ marginTop: 16 }}>
        <div className="ch" style={{ padding: "18px 18px 12px" }}>
          <div>
            <h3>{label}</h3>
            <p className="sm mut" style={{ marginTop: 4 }}>{`${k} · ${rows.length} fields, ${records} records`}</p>
          </div>
          <button className="btn m" type="button" onClick={() => openField(k, "-1")}>
            <Icon name="plus" /> Add field
          </button>
        </div>
        <div className="scroll">
          <table className="stack cft">
            <thead>
              <tr>
                <th style={{ width: 44 }}>
                  <input type="checkbox" aria-label="Select all fields" />
                </th>
                <th>Field</th>
                <th>Slug</th>
                <th>Type</th>
                <th>Required</th>
                <th>In table</th>
                <th className="r">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <tr key={f.ref}>
                  <td data-l="">
                    <input type="checkbox" aria-label={`Select ${f.n}`} />
                  </td>
                  <td data-l="Field">
                    <span className="fic">{ft(f.t)[2]}</span>
                    <b>{f.n}</b>
                  </td>
                  <td className="mut num" data-l="Slug">
                    <span data-noi18n>{f.k}</span>
                  </td>
                  <td data-l="Type">
                    <div className="tchips">
                      <TypeChips f={f} />
                    </div>
                  </td>
                  <td data-l="Required">
                    <span className="mut">{f.req ? "Required" : "Optional"}</span>
                    {f.core ? (
                      <>
                        {" "}
                        <span className="tchip o">Protected</span>
                      </>
                    ) : null}
                  </td>
                  <td className="mut" data-l="In table">
                    {f.tbl ? "Yes" : "No"}
                  </td>
                  <td className="r" data-l="Actions">
                    <div className="iacts">
                      <button className="ib" type="button" aria-label={`Edit ${f.n}`} title="Edit" onClick={() => openField(k, f.ref)}>
                        <EditIcon />
                      </button>
                      {f.core ? null : (
                        <button className="ib del" type="button" aria-label={`Delete ${f.n}`} title="Delete" onClick={() => openModal(<FieldDeleteDialog k={k} i={+f.ref} />)}>
                          <Icon name="trash" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="sm mut" style={{ padding: "12px 18px", borderTop: "1px solid var(--line)" }}>
          Protected fields come with the module: you can rename them, but not delete them or change their type. Custom fields appear in the create and edit forms and, if “In table” is on, as table columns.
        </p>
      </div>
    </>
  );
}

/** Opens the field form: at = "-1" (new), "c{i}" (protected field i) or "{i}" (custom field i). */
function openField(k: CmsKey, at: string) {
  openModal(<FieldDialog k={k} at={at} />);
}

function Switch({ id, on, label, disabled, onChange }: { id: string; on: boolean; label: string; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="swr">
      <input type="checkbox" id={id} checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="sw"></span>
      {label}
    </label>
  );
}

function FieldDialog({ k, at }: { k: CmsKey; at: string }) {
  const isNew = at === "-1";
  const core = at[0] === "c";
  const [f] = useState<FieldRow>(() =>
    isNew
      ? { core: false, ref: "-1", n: "", k: "", t: "text", o: "", req: false, tbl: true }
      : core
        ? coreRows(k)[+at.slice(1)]
        : customRows(useCms.getState().fields[k] || EMPTY)[+at]
  );
  const [n, setN] = useState(f.n);
  const [slug, setSlug] = useState(f.k);
  const [t, setT] = useState(f.t);
  const [o, setO] = useState(Array.isArray(f.o) ? f.o.join(", ") : f.o || "");
  const [req, setReq] = useState(f.req);
  const [tbl, setTbl] = useState(f.tbl);
  const label = CFE.find((e) => e[0] === k)?.[1] ?? k;

  const save = () => {
    const name = n.trim();
    if (!name) {
      focusField("ff-n");
      toast("Name is required");
      return;
    }
    if (core) saveCoreField(k, +at.slice(1), name, tbl);
    else {
      const key = slug.trim() || sl(name).replace(/-/g, "_");
      const others = [...coreRows(k), ...customRows(useCms.getState().fields[k] || EMPTY).filter((x) => x.ref !== at)];
      if (others.some((x) => x.k === key)) {
        focusField("ff-k");
        toast("Slug is already used");
        return;
      }
      saveCustomField(k, at, { n: name, k: key, t, o, req: req ? "Yes" : "No", tbl: tbl ? "Yes" : "No" });
    }
    closeModal();
    toast(isNew ? "Field added" : "Field saved");
  };

  return (
    <ModalFrame
      title={isNew ? "Add field" : "Edit field"}
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" onClick={save}>
            Save field
          </button>
        </>
      }
    >
      <p className="sm mut" style={{ margin: "-6px 0 14px" }}>{`Table: ${label} (${k})`}</p>
      <div className="form">
        <div className="fld">
          <label htmlFor="ff-n">
            Name <em>*</em>
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <span className="fic big" id="ff-ic">
              {ft(t)[2]}
            </span>
            <input
              className="in"
              id="ff-n"
              value={n}
              onChange={(e) => {
                setN(e.target.value);
                if (!core && isNew) setSlug(sl(e.target.value).replace(/-/g, "_"));
              }}
            />
          </div>
        </div>
        <div className="fld">
          <label htmlFor="ff-k">
            Slug <em>*</em>
          </label>
          <input className="in num" id="ff-k" value={slug} disabled={core} placeholder="auto from name" onChange={(e) => setSlug(e.target.value)} />
        </div>
        <div className="fld w">
          <label htmlFor="ff-t">Type</label>
          <select className="in" id="ff-t" value={t} disabled={core} onChange={(e) => setT(e.target.value)}>
            {Object.entries(FT).map(([tk, v]) => (
              <option key={tk} value={tk}>
                {`${v[0]} · ${v[1]}`}
              </option>
            ))}
          </select>
        </div>
        <div className="fld w" id="ff-ow" style={t === "select" ? undefined : { display: "none" }}>
          <label htmlFor="ff-o">Options, comma separated</label>
          <input className="in" id="ff-o" value={o} disabled={core} onChange={(e) => setO(e.target.value)} />
        </div>
        <div className="fld w">
          <Switch id="ff-req" on={req} label="Required" disabled={core} onChange={setReq} />
        </div>
        <div className="fld w">
          <Switch id="ff-tbl" on={tbl} label="Show in table" onChange={setTbl} />
        </div>
      </div>
    </ModalFrame>
  );
}

function FieldDeleteDialog({ k, i }: { k: CmsKey; i: number }) {
  const [name] = useState(() => useCms.getState().fields[k]?.[i]?.n ?? "");
  return (
    <ModalFrame
      title="Delete field?"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button
            className="btn r"
            type="button"
            onClick={() => {
              deleteCustomField(k, i);
              closeModal();
              toast("Deleted");
            }}
          >
            Delete
          </button>
        </>
      }
    >
      <p className="mut">{`“${name}” and its values in ${k} records will be removed.`}</p>
    </ModalFrame>
  );
}
