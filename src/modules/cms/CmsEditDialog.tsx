"use client";
/**
 * Create / edit / delete dialogs of a content record (the prototype's cmEdit,
 * fldHtml, cmSave, cmDel, cmDelOk).
 *
 *   openCmsEdit("merch")            // "New merchant"
 *   openCmsEdit("merch", "MR-1001") // "Edit merchant"
 *   openCmsDelete("merch", "MR-1001")
 *
 * Dialogs render in the shell's modal host (outside the route context), so
 * links are built with cmsHref() and navigation uses the Next router.
 */
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useCms, CMS_MODELS, type CmsItem, type CmsKey } from "@/core/store/cms";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { ModalFrame } from "@/ui";
import { cx } from "@/lib/format";
import { deleteCmsItem, saveCmsItem } from "./actions";
import { cmVal, useCmsFields, useCustomFields } from "./fields";
import { cmsHref, str, titleOf } from "./helpers";
import type { FieldDef } from "./types";

export const openCmsEdit = (key: CmsKey, id = "") => openModal(<CmsEditDialog cmsKey={key} id={id} />, { wide: true });
export const openCmsDelete = (key: CmsKey, id: string) => openModal(<CmsDeleteDialog cmsKey={key} id={id} />);

const EMPTY_ITEM: CmsItem = { id: "", cf: {} };

/** Options shown by a select: its options, plus the stored value when it is not one of them (so it is not lost). */
function selectOptions(F: FieldDef, v: string) {
  const o = F.o || [];
  return v && !o.includes(v) ? [...o, v] : o;
}

/** Form value of a field: required selects start on their first option, like the browser did. */
function initialValue(F: FieldDef, x: CmsItem) {
  const v = str(cmVal(x, F));
  if (F.t === "select" && F.required && !v) return (F.o || [])[0] ?? "";
  return v;
}

function CmsEditDialog({ cmsKey, id }: { cmsKey: CmsKey; id: string }) {
  const router = useRouter();
  const M = CMS_MODELS[cmsKey];
  const F = useCmsFields(cmsKey);
  const custom = useCustomFields(cmsKey);
  const x = useCms((s) => (id ? s.items[cmsKey].find((i) => i.id === id) : undefined)) || EMPTY_ITEM;
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(F.map((f) => [f.k, initialValue(f, x)])));
  const refs = useRef<Record<string, HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null>>({});
  const set = (k: string, v: string) => setVals((s) => ({ ...s, [k]: v }));
  const val = (f: FieldDef) => vals[f.k] ?? initialValue(f, x);

  const save = () => {
    const core: Record<string, unknown> = {};
    const cf: Record<string, unknown> = {};
    for (const f of F) {
      const v = val(f).trim();
      if (f.required && !v) {
        refs.current[f.k]?.focus();
        toast(`${f.n} is required`);
        return;
      }
      (f.core ? core : cf)[f.k] = f.t === "number" && v !== "" ? +v : v;
    }
    const saved = saveCmsItem(cmsKey, id, core, cf);
    closeModal();
    toast(id ? "Saved" : `${M.l} created`);
    if (!id) router.push(cmsHref(cmsKey, saved.id));
  };

  const control = (f: FieldDef) => {
    const domId = "cm-" + f.k;
    const v = val(f);
    const ref = (el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null) => {
      refs.current[f.k] = el;
    };
    if (f.t === "select")
      return (
        <select className="in" id={domId} ref={ref} value={v} onChange={(e) => set(f.k, e.target.value)}>
          {f.required ? null : <option value="">—</option>}
          {selectOptions(f, v).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
    if (f.t === "area") return <textarea className="in" id={domId} ref={ref} rows={4} value={v} onChange={(e) => set(f.k, e.target.value)} />;
    const type = f.t === "number" ? "number" : f.t === "date" ? "date" : f.t === "url" ? "url" : "text";
    return <input className="in" id={domId} ref={ref} type={type} value={v} onChange={(e) => set(f.k, e.target.value)} />;
  };

  return (
    <ModalFrame
      title={`${id ? "Edit" : "New"} ${M.l.toLowerCase()}`}
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" onClick={save}>
            {id ? "Save changes" : "Create"}
          </button>
        </>
      }
    >
      <div className="form">
        {F.map((f, j) => (
          <div key={f.k} className={cx("fld", (f.t === "area" || (F.length % 2 && j === F.length - 1)) && "w")}>
            <label htmlFor={"cm-" + f.k}>
              {f.n}
              {f.required ? (
                <>
                  {" "}
                  <em>*</em>
                </>
              ) : null}
            </label>
            {control(f)}
          </div>
        ))}
      </div>
      {custom.length ? (
        <p className="sm mut" style={{ marginTop: 12 }}>
          {`Fields after “${M.f[M.f.length - 1][1]}” are custom fields from Settings · Content.`}
        </p>
      ) : null}
    </ModalFrame>
  );
}

function CmsDeleteDialog({ cmsKey, id }: { cmsKey: CmsKey; id: string }) {
  const router = useRouter();
  const M = CMS_MODELS[cmsKey];
  const x = useCms((s) => s.items[cmsKey].find((i) => i.id === id));
  const ok = () => {
    deleteCmsItem(cmsKey, id);
    closeModal();
    toast("Deleted");
    router.push(cmsHref(cmsKey));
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
      <p className="mut">{`“${x ? titleOf(cmsKey, x) : ""}” and its related records will be removed.`}</p>
    </ModalFrame>
  );
}
