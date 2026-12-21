"use client";
/**
 * Settings → Trade → Tender TZ templates (mounted by Settings at /admin/settings/tztpl).
 * Category list on the left; the selected template's sections on the right:
 * field sections are edited as a table, checkbox sections as tiles.
 *
 * The templates live in ucode (/api/admin/templates, see ./templates.ts).
 * Every change is saved at once, as the whole template. A buyer's new tender
 * uses a template as it is at that moment, if it is shown to buyers; a
 * published tender keeps its own specification.
 */
import { Fragment, useEffect, useRef, useState } from "react";
import { TEMPLATE_LANGS, type AdminTemplate, type TzFieldType, type TzItem, type TzSection } from "@/data/tenders";
import { Icon, LoadError, Loading, ModalFrame, Pill } from "@/ui";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { cx } from "@/lib/format";
import { day } from "@/modules/companies/real";
import { EditIcon, TrashIcon } from "./shared";
import { useTemplates } from "./templates";

type Template = AdminTemplate;
/** Changes one section of a template. */
const withSection = (t: Template, si: number, fn: (s: TzSection) => TzSection): Template => ({ ...t, sec: t.sec.map((s, i) => (i === si ? fn(s) : s)) });
/** Runs a change of the open template; says what went wrong, or `done`. */
const run = async (key: string, fn: (t: Template) => Template, done: string) => toast((await useTemplates.getState().change(key, fn)) || done);

const pad2 = (n: number) => String(n).padStart(2, "0");
const typeLabel = (t?: string) => (t === "select" ? "Dropdown" : t === "number" ? "Number" : t === "date" ? "Date" : "Text");

export default function TzTemplatesSettings() {
  const templates = useTemplates((s) => s.templates);
  const error = useTemplates((s) => s.error);
  const selected = useTemplates((s) => s.selected);
  const busy = useTemplates((s) => s.busy);
  const select = useTemplates((s) => s.select);
  const load = useTemplates((s) => s.load);
  useEffect(() => {
    void load();
  }, [load]);
  if (!templates) return error ? <LoadError error={error} reload={load} /> : <Loading />;
  const t = templates.find((x) => x.id === selected) || templates[0];
  if (!t) return <div className="card empty">No records yet</div>;
  const groups = [...new Set(templates.map((x) => x.path[0] ?? ""))];
  const filled = t.sec.some((s) => s.items.length);

  return (
    <div className="tzsg">
      <div className="card p0 tzsl">
        <div className="ch" style={{ padding: "14px 14px 8px", margin: 0 }}>
          <b>Categories</b>
          <button className="btn s m" type="button" onClick={() => openModal(<TemplateDialog id={null} />)}>
            <Icon name="plus" /> Add
          </button>
        </div>
        {groups.map((g) => (
          <Fragment key={g}>
            <div className="grp" style={{ padding: "8px 14px 4px" }}>
              {g}
            </div>
            {templates
              .filter((x) => x.path[0] === g)
              .map((x) => (
                <button key={x.id} type="button" className={cx("tzli", x.id === t.id && "on")} onClick={() => select(x.id)}>
                  <b>{x.path[x.path.length - 1]}</b>
                  <span>
                    {`${x.path[1] ?? ""} · ${x.sec.length} sections`}
                    {x.shown ? null : " · "}
                    {x.shown ? null : "Hidden"}
                  </span>
                </button>
              ))}
          </Fragment>
        ))}
      </div>
      <div>
        <div className="card">
          <div className="ch">
            <div>
              <div className="eb">Template</div>
              <h3 style={{ marginTop: 4 }}>{t.path.join(" / ")}</h3>
              <p className="sm mut">{`${t.lang} version · sizes ${t.sizes} · item type ${t.type}`}</p>
              <p className="sm mut">
                {`Changed ${day(t.changedAt)}`}
                {t.changedBy ? " · " : null}
                {t.changedBy ? <bdi data-noi18n>{t.changedBy}</bdi> : null}
              </p>
            </div>
            <div className="acts" style={{ alignItems: "center" }}>
              <Pill tone={t.shown ? "ok" : "wa"}>{t.shown ? "Shown to buyers" : "Hidden from buyers"}</Pill>
              <button
                className={t.shown ? "btn s" : "btn s m"}
                type="button"
                disabled={busy || (!t.shown && !filled)}
                title={!t.shown && !filled ? "Add at least one field or item first" : undefined}
                onClick={() => run(t.id, (x) => ({ ...x, shown: !x.shown }), t.shown ? "Hidden from buyers" : "Shown to buyers")}
              >
                {t.shown ? "Hide from buyers" : "Show to buyers"}
              </button>
              <button className="btn s" type="button" onClick={() => openModal(<TemplateDialog id={t.id} />)}>
                <EditIcon /> Edit
              </button>
              <button className="btn s r" type="button" onClick={() => openModal(<DeleteTemplateDialog id={t.id} />)}>
                <TrashIcon /> Delete
              </button>
            </div>
          </div>
          <p className="sm mut">
            Buyers pick this category in step 1 of a new tender. Step 2 shows these sections in this order: field sections become inputs, checkbox sections become requirement tiles. Ticked items are on by default.
          </p>
          <p className="sm mut" style={{ marginTop: 8 }}>
            Every change is saved at once. A new tender uses the template as it is at that moment; tenders already published keep their specification.
          </p>
          {t.shown ? null : <div className="tzwarn">This template is hidden: buyers do not see this category yet. Show it to buyers when it is ready.</div>}
        </div>
        {t.sec.map((s, si) => (
          <SectionCard key={`${t.id}-${si}`} t={t} s={s} si={si} />
        ))}
        <button className="btn m" type="button" onClick={() => openModal(<SectionDialog tplId={t.id} si={-1} />)}>
          <Icon name="plus" /> Add section
        </button>
      </div>
    </div>
  );
}

function SectionCard({ t, s, si }: { t: Template; s: TzSection; si: number }) {
  const busy = useTemplates((st) => st.busy);
  const move = (d: number) =>
    run(
      t.id,
      (x) => {
        const sec = [...x.sec];
        [sec[si], sec[si + d]] = [sec[si + d], sec[si]];
        return { ...x, sec };
      },
      "Section moved"
    );
  const del = (ii: number) => run(t.id, (x) => withSection(x, si, (sx) => ({ ...sx, items: sx.items.filter((_, i) => i !== ii) })), "Item deleted");
  const toggleOn = (ii: number) => run(t.id, (x) => withSection(x, si, (sx) => ({ ...sx, items: sx.items.map((it, i) => (i === ii ? { ...it, on: !it.on } : it)) })), "Saved");
  return (
    <div className="card tzes">
      <div className="ch">
        <div className="tzsh" style={{ margin: 0 }}>
          <span className="tzn">{pad2(si + 1)}</span>
          <div>
            <h3>
              {s.n} <span className="tchip">{s.k === "f" ? "Fields" : "Checkboxes"}</span>
              {s.files ? (
                <>
                  {" "}
                  <span className="tchip">+ files</span>
                </>
              ) : null}
            </h3>
            <p className="sm mut">{s.d}</p>
          </div>
        </div>
        <div className="iacts">
          <button className="ib" type="button" aria-label="Move up" disabled={busy || !si} onClick={() => move(-1)}>
            ↑
          </button>
          <button className="ib" type="button" aria-label="Move down" disabled={busy || si >= t.sec.length - 1} onClick={() => move(1)}>
            ↓
          </button>
          <button className="ib" type="button" aria-label="Edit section" onClick={() => openModal(<SectionDialog tplId={t.id} si={si} />)}>
            <EditIcon />
          </button>
          <button className="ib del" type="button" aria-label="Delete section" onClick={() => openModal(<DeleteSectionDialog tplId={t.id} si={si} />)}>
            <TrashIcon />
          </button>
        </div>
      </div>
      {s.k === "f" ? (
        <>
          <div className="scroll">
            <table className="stack">
              <thead>
                <tr>
                  <th>Field</th>
                  <th>Type</th>
                  <th>Required</th>
                  <th>Default / options</th>
                  <th className="r">Actions</th>
                </tr>
              </thead>
              <tbody>
                {s.items.map((it, ii) => (
                  <tr key={ii}>
                    <td>
                      <b>{it.l}</b>
                    </td>
                    <td>{typeLabel(it.t)}</td>
                    <td className="mut">{it.req ? "Required" : "Optional"}</td>
                    <td className="mut">{it.o ? it.o.join(", ") : it.v || it.ph || "—"}</td>
                    <td className="r">
                      <div className="iacts">
                        <button className="ib" type="button" aria-label={`Edit ${it.l}`} onClick={() => openModal(<FieldDialog tplId={t.id} si={si} ii={ii} />)}>
                          <EditIcon />
                        </button>
                        <button className="ib del" type="button" aria-label={`Delete ${it.l}`} disabled={busy} onClick={() => del(ii)}>
                          <TrashIcon />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="btn s" type="button" style={{ marginTop: 10 }} onClick={() => openModal(<FieldDialog tplId={t.id} si={si} ii={-1} />)}>
            <Icon name="plus" /> Add field
          </button>
        </>
      ) : (
        <>
          <div className="tzc">
            {s.items.map((it, ii) => (
              <span key={ii} className={cx("tzck ed", it.on && "on")}>
                <button className="tzt" type="button" aria-pressed={!!it.on} aria-label={`Ticked by default: ${it.l}`} disabled={busy} onClick={() => toggleOn(ii)}>
                  <i></i>
                </button>
                <span>{it.l}</span>
                <button className="tzx" type="button" aria-label={`Delete ${it.l}`} disabled={busy} onClick={() => del(ii)}>
                  ×
                </button>
              </span>
            ))}
          </div>
          <AddItemForm tplId={t.id} si={si} name={s.n} />
        </>
      )}
    </div>
  );
}

/** Inline form that adds a checkbox item (ticked by default). */
function AddItemForm({ tplId, si, name }: { tplId: string; si: number; name: string }) {
  const change = useTemplates((s) => s.change);
  const [v, setV] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  return (
    <form
      className="tzadd"
      onSubmit={async (e) => {
        e.preventDefault();
        const val = v.trim();
        if (!val) {
          ref.current?.focus();
          return;
        }
        const problem = await change(tplId, (x) => withSection(x, si, (sx) => ({ ...sx, items: [...sx.items, { l: val, on: true }] })));
        if (!problem) setV("");
        toast(problem || "Item added");
      }}
    >
      <input ref={ref} className="in" placeholder="New checkbox item" aria-label={`New checkbox item in ${name}`} value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn s">
        <Icon name="plus" /> Add
      </button>
    </form>
  );
}

const Cancel = () => (
  <button className="btn" type="button" onClick={closeModal}>
    Cancel
  </button>
);

const LANGS: readonly string[] = TEMPLATE_LANGS;

/** New / edit template (category path, language, sizes, item type, copy source). */
function TemplateDialog({ id }: { id: string | null }) {
  const templates = useTemplates((s) => s.templates) ?? [];
  const t = id ? templates.find((x) => x.id === id) : undefined;
  const [path, setPath] = useState(t ? t.path.join(" / ") : "Clothing and accessories / Women’s clothing / ");
  const [lang, setLang] = useState(t && LANGS.includes(t.lang) ? t.lang : LANGS[0]);
  const [sizes, setSizes] = useState(t ? t.sizes : "XS–XXL");
  const [type, setType] = useState(t ? t.type : "");
  const [copy, setCopy] = useState("");
  const pathRef = useRef<HTMLInputElement>(null);

  const submit = async () => {
    const p = path
      .split("/")
      .map((x) => x.trim())
      .filter(Boolean);
    if (p.length < 2) {
      pathRef.current?.focus();
      toast("Enter at least two levels, for example Home textile / Towels");
      return;
    }
    const head = { path: p, lang, sizes, type };
    const store = useTemplates.getState();
    const problem = t ? await store.change(t.id, (x) => ({ ...x, ...head })) : await store.create(head, copy);
    if (problem) return toast(problem);
    closeModal();
    toast("Template saved");
  };

  return (
    <ModalFrame
      title={t ? "Edit template" : "New template"}
      footer={
        <>
          <Cancel />
          <button className="btn m" type="button" onClick={submit}>
            Save
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld w">
          <label htmlFor="tt-p">Category path (use / between levels) *</label>
          <input ref={pathRef} className="in" id="tt-p" value={path} onChange={(e) => setPath(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="tt-l">Language</label>
          <select className="in" id="tt-l" value={lang} onChange={(e) => setLang(e.target.value)}>
            {LANGS.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
        <div className="fld">
          <label htmlFor="tt-s">Size range</label>
          <input className="in" id="tt-s" value={sizes} onChange={(e) => setSizes(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="tt-t">Item type</label>
          <input className="in" id="tt-t" value={type} onChange={(e) => setType(e.target.value)} />
        </div>
        {t ? null : (
          <div className="fld">
            <label htmlFor="tt-c">Start from</label>
            <select className="in" id="tt-c" value={copy} onChange={(e) => setCopy(e.target.value)}>
              <option value="">Empty template</option>
              {templates.map((x) => (
                <option key={x.id} value={x.id}>
                  {`Copy of ${x.path[x.path.length - 1]}`}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {t ? null : (
        <p className="sm mut" style={{ marginTop: 10 }}>
          A new template starts hidden from buyers. Show it to buyers when it is ready.
        </p>
      )}
    </ModalFrame>
  );
}

function DeleteTemplateDialog({ id }: { id: string }) {
  const t = useTemplates((s) => s.templates?.find((x) => x.id === id));
  const del = useTemplates((s) => s.remove);
  return (
    <ModalFrame
      title="Delete template"
      footer={
        <>
          <Cancel />
          <button
            className="btn r"
            type="button"
            onClick={async () => {
              const problem = await del(id);
              closeModal();
              toast(problem || "Template deleted");
            }}
          >
            Delete
          </button>
        </>
      }
    >
      <p>
        Delete the template <b>{t ? t.path.join(" / ") : ""}</b>? Tenders already published keep their specification.
      </p>
    </ModalFrame>
  );
}

/** New / edit section: name, hint, type (fixed once it has items), file uploads. */
function SectionDialog({ tplId, si }: { tplId: string; si: number }) {
  const s = useTemplates((st) => (si > -1 ? st.templates?.find((x) => x.id === tplId)?.sec[si] : undefined));
  const [n, setN] = useState(s ? s.n : "");
  const [d, setD] = useState(s ? s.d : "Tick the requirements to include in the specification.");
  const [k, setK] = useState<"c" | "f">(s && s.k === "f" ? "f" : "c");
  const [files, setFiles] = useState(s && s.files ? "1" : "");
  const nameRef = useRef<HTMLInputElement>(null);

  const submit = async () => {
    const name = n.trim();
    if (!name) {
      nameRef.current?.focus();
      toast("Enter a section name");
      return;
    }
    const data = { n: name, d, k, files: files ? 1 : 0 };
    const problem = await useTemplates.getState().change(tplId, (x) => (si > -1 ? withSection(x, si, (sx) => ({ ...sx, ...data })) : { ...x, sec: [...x.sec, { ...data, items: [] }] }));
    if (problem) return toast(problem);
    closeModal();
    toast("Section saved");
  };

  return (
    <ModalFrame
      title={s ? "Edit section" : "New section"}
      footer={
        <>
          <Cancel />
          <button className="btn m" type="button" onClick={submit}>
            Save
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld w">
          <label htmlFor="ts-n">Section name *</label>
          <input ref={nameRef} className="in" id="ts-n" value={n} onChange={(e) => setN(e.target.value)} />
        </div>
        <div className="fld w">
          <label htmlFor="ts-d">Hint under the title</label>
          <input className="in" id="ts-d" value={d} onChange={(e) => setD(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="ts-k">Section type</label>
          <select className="in" id="ts-k" value={k} disabled={!!s && s.items.length > 0} onChange={(e) => setK(e.target.value === "f" ? "f" : "c")}>
            <option value="c">Checkboxes</option>
            <option value="f">Fields</option>
          </select>
        </div>
        <div className="fld">
          <label htmlFor="ts-f">File uploads</label>
          <select className="in" id="ts-f" value={files} onChange={(e) => setFiles(e.target.value)}>
            <option value="">No</option>
            <option value="1">Size chart and patterns</option>
          </select>
        </div>
      </div>
    </ModalFrame>
  );
}

function DeleteSectionDialog({ tplId, si }: { tplId: string; si: number }) {
  const s = useTemplates((st) => st.templates?.find((x) => x.id === tplId)?.sec[si]);
  return (
    <ModalFrame
      title="Delete section"
      footer={
        <>
          <Cancel />
          <button
            className="btn r"
            type="button"
            onClick={async () => {
              const problem = await useTemplates.getState().change(tplId, (x) => ({ ...x, sec: x.sec.filter((_, i) => i !== si) }));
              closeModal();
              toast(problem || "Section deleted");
            }}
          >
            Delete
          </button>
        </>
      }
    >
      <p>
        Delete the section <b>{s?.n}</b>
        {` with its ${s?.items.length ?? 0} items?`}
      </p>
    </ModalFrame>
  );
}

const FIELD_TYPES: [TzFieldType, string][] = [
  ["text", "Text"],
  ["number", "Number"],
  ["select", "Dropdown"],
  ["date", "Date"],
];

/** New / edit field of a field section. */
function FieldDialog({ tplId, si, ii }: { tplId: string; si: number; ii: number }) {
  const it = useTemplates((st) => (ii > -1 ? st.templates?.find((x) => x.id === tplId)?.sec[si]?.items[ii] : undefined));
  const [l, setL] = useState(it ? it.l : "");
  const [t, setT] = useState<TzFieldType>(it?.t && FIELD_TYPES.some((f) => f[0] === it.t) ? it.t : "text");
  const [req, setReq] = useState(!it || it.req ? "1" : "");
  const [o, setO] = useState(it ? (it.o ? it.o.join(", ") : it.v || "") : "");
  const [ph, setPh] = useState((it && it.ph) || "");
  const lRef = useRef<HTMLInputElement>(null);
  const oRef = useRef<HTMLInputElement>(null);

  const submit = async () => {
    const label = l.trim();
    if (!label) {
      lRef.current?.focus();
      toast("Enter a field label");
      return;
    }
    const item: TzItem = { l: label, t, req: req ? 1 : 0, ph };
    if (t === "select")
      item.o = o
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
    else if (o) item.v = o;
    if (t === "select" && !item.o?.length) {
      oRef.current?.focus();
      toast("Add at least one option");
      return;
    }
    const problem = await useTemplates.getState().change(tplId, (x) => withSection(x, si, (sx) => ({ ...sx, items: ii > -1 ? sx.items.map((old, i) => (i === ii ? item : old)) : [...sx.items, item] })));
    if (problem) return toast(problem);
    closeModal();
    toast("Field saved");
  };

  return (
    <ModalFrame
      title={it ? "Edit field" : "New field"}
      footer={
        <>
          <Cancel />
          <button className="btn m" type="button" onClick={submit}>
            Save
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld w">
          <label htmlFor="ti-l">Field label *</label>
          <input ref={lRef} className="in" id="ti-l" value={l} onChange={(e) => setL(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="ti-t">Type</label>
          <select className="in" id="ti-t" value={t} onChange={(e) => setT(e.target.value as TzFieldType)}>
            {FIELD_TYPES.map(([k, lab]) => (
              <option key={k} value={k}>
                {lab}
              </option>
            ))}
          </select>
        </div>
        <div className="fld">
          <label htmlFor="ti-r">Required</label>
          <select className="in" id="ti-r" value={req} onChange={(e) => setReq(e.target.value)}>
            <option value="1">Required</option>
            <option value="">Optional</option>
          </select>
        </div>
        <div className="fld w">
          <label htmlFor="ti-o">Default value, or dropdown options separated by commas</label>
          <input ref={oRef} className="in" id="ti-o" value={o} onChange={(e) => setO(e.target.value)} />
        </div>
        <div className="fld w">
          <label htmlFor="ti-p">Placeholder</label>
          <input className="in" id="ti-p" value={ph} onChange={(e) => setPh(e.target.value)} />
        </div>
      </div>
    </ModalFrame>
  );
}
