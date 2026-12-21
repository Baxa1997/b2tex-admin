"use client";
/**
 * Tree settings table: regions, industries, audit standard, order stages
 * (the prototype's treeView, tgl, tEdit, tSave, tDel, tDelOk).
 * A node's children are the rows whose `p` is its id; `levels` names the node
 * type per depth, and a field with a levels list only applies to those types.
 */
import { useMemo, useState, type ReactNode } from "react";
import { useSettings, type SettingsTable } from "@/core/store/settings";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { Icon, ModalFrame, Pill } from "@/ui";
import { TREE_COLS, fieldsOf, formFields, nodesOf } from "./tables";
import { FormFields, focusField, initValues, readValues } from "./FormFields";
import { countNested, deleteNode, nodeKey, saveNode, useSettingsPage } from "./store";
import type { SetField, TreeNode } from "./types";

export function TreeTable({ m, q }: { m: string; q: string }) {
  const M = useSettings((s) => s.tables[m]);
  const collapsed = useSettingsPage((s) => s.collapsed);
  const toggleNode = useSettingsPage((s) => s.toggleNode);
  const nodes = nodesOf(M);
  const levels = M.levels || [];
  const cols = TREE_COLS[m] || [];

  const byParent = useMemo(() => {
    const map = new Map<string | null, TreeNode[]>();
    for (const n of nodes) {
      const p = n.p ?? null;
      const arr = map.get(p);
      if (arr) arr.push(n);
      else map.set(p, [n]);
    }
    return map;
  }, [nodes]);
  const kids = (p: string | null) => byParent.get(p) || [];
  const match = (n: TreeNode): boolean => !q || n.n.toLowerCase().includes(q) || kids(n.id).some(match);

  const rows: ReactNode[] = [];
  const walk = (p: string | null, d: number) => {
    for (const n of kids(p)) {
      if (!match(n)) continue;
      const k = kids(n.id);
      const key = nodeKey(m, n.id);
      const open = !!q || !collapsed[key];
      const li = levels.indexOf(n.type);
      const next = li < levels.length - 1 ? levels[li + 1] : null;
      rows.push(
        <tr key={n.id} className={`tr${d}`}>
          <td data-l="Name">
            <div className="tnode" style={{ paddingLeft: d * 22 }}>
              {k.length ? (
                <button className={open ? "tcar on" : "tcar"} type="button" aria-expanded={open} aria-label={`${open ? "Collapse" : "Expand"} ${n.n}`} onClick={() => toggleNode(key)}>
                  ›
                </button>
              ) : (
                <span className="tcar sp"></span>
              )}
              <b>{n.n}</b>
              <Pill tone="nt">{n.type}</Pill>
              {k.length ? <span className="sm mut">{k.length}</span> : null}
            </div>
          </td>
          {cols.map((c) => (
            <td key={c[0]} className={c[2] ? "rc" : undefined} data-l={c[0]}>
              {c[1](n)}
            </td>
          ))}
          <td className="r" data-l="Actions">
            <div className="acts" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
              {next ? (
                <button className="btn s" type="button" title={`Add ${next.toLowerCase()}`} onClick={() => openNodeEdit(m, { p: n.id })}>
                  <Icon name="plus" />
                  <span className="tl-l">{next}</span>
                </button>
              ) : null}
              <button className="btn s" type="button" onClick={() => openNodeEdit(m, { id: n.id })}>
                Edit
              </button>
              <button className="btn s r" type="button" aria-label={`Delete ${n.n}`} onClick={() => openNodeDelete(m, n.id)}>
                <Icon name="x" />
              </button>
            </div>
          </td>
        </tr>
      );
      if (open) walk(n.id, d + 1);
    }
  };
  walk(null, 0);

  return (
    <div className="card p0">
      <div className="scroll">
        <table className={M.wide ? "stack tree wide" : "stack tree"}>
          <thead>
            <tr>
              <th>Name</th>
              {cols.map((c) => (
                <th key={c[0]} className={c[2] ? "rc" : undefined}>
                  {c[0]}
                </th>
              ))}
              <th className="r">
                <span className="vh">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows
            ) : (
              <tr>
                <td colSpan={9} className="empty" data-l="">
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

/** Where a node form points: an existing node (id) or a new node under parent p (null = top level). */
type NodeRef = { id: string; p?: undefined } | { id?: undefined; p: string | null };

/** Resolves the node, its parent, its type and its form fields (the prototype's tEdit). */
function nodeForm(M: SettingsTable, ref: NodeRef) {
  const nodes = nodesOf(M);
  const levels = M.levels || [];
  const n = ref.id ? (nodes.find((x) => x.id === ref.id) ?? null) : null;
  const pid = n ? n.p : ref.p || null;
  const par = pid ? (nodes.find((x) => x.id === pid) ?? null) : null;
  const type = n ? n.type : levels[par ? levels.indexOf(par.type) + 1 : 0];
  const F: SetField[] = [["n", "Name"], ...fieldsOf(M).filter((f) => !f[4] || f[4].includes(type))];
  return { n, pid, par, type, F };
}

/** Opens the form of a tree node: edit { id } or add under { p }. */
export function openNodeEdit(m: string, ref: NodeRef) {
  const { F } = nodeForm(useSettings.getState().tables[m], ref);
  openModal(<NodeDialog m={m} nref={ref} />, { wide: F.length > 6 });
}

function NodeDialog({ m, nref }: { m: string; nref: NodeRef }) {
  const tables = useSettings((s) => s.tables);
  const [{ n, pid, par, type, F: fields }] = useState(() => nodeForm(tables[m], nref));
  const F = useMemo(() => formFields(m, fields, tables, false), [m, fields, tables]);
  const [vals, setVals] = useState(() => initValues(F, n || {}));

  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    const o = readValues(F, vals);
    if (!String(o.n).trim()) {
      focusField("tf-n");
      toast("Name is required");
      return;
    }
    setBusy(true);
    // A table kept in the backend can refuse the change; the form then stays open.
    if (!(await saveNode(m, { id: n?.id, p: pid, type }, o))) return setBusy(false);
    closeModal();
    toast(n ? "Saved" : `${type} added`);
  };

  return (
    <ModalFrame
      title={`${n ? "Edit " : "New "}${type.toLowerCase()}`}
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" disabled={busy} onClick={save}>
            {n ? "Save" : "Create"}
          </button>
        </>
      }
    >
      {par ? <p className="sm mut" style={{ marginBottom: 12 }}>{`Inside ${par.type.toLowerCase()} “${par.n}”`}</p> : null}
      <FormFields fields={F} values={vals} onChange={(k, v) => setVals((s) => ({ ...s, [k]: v }))} pre="tf" />
    </ModalFrame>
  );
}

function openNodeDelete(m: string, id: string) {
  openModal(<NodeDeleteDialog m={m} id={id} />);
}

function NodeDeleteDialog({ m, id }: { m: string; id: string }) {
  const M = useSettings((s) => s.tables[m]);
  const [info] = useState(() => {
    const nodes = nodesOf(M);
    const n = nodes.find((x) => x.id === id);
    return n ? { n: n.n, type: n.type, cnt: countNested(nodes, id) } : null;
  });
  if (!info) return null;
  return (
    <ModalFrame
      title={`Delete ${info.type.toLowerCase()}?`}
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button
            className="btn r"
            type="button"
            onClick={async () => {
              closeModal();
              if (await deleteNode(m, id)) toast("Deleted");
            }}
          >
            Delete
          </button>
        </>
      }
    >
      <p className="mut">{`“${info.n}”${info.cnt ? ` and ${info.cnt} nested ${info.cnt === 1 ? "item" : "items"}` : ""} will be removed.`}</p>
    </ModalFrame>
  );
}
