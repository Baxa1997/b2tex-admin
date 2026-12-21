"use client";
/**
 * Settings module state and actions.
 *
 * Table rows live in the shared settings store (core/store/settings, the
 * prototype's SET) and custom field definitions in the cms store; the actions
 * below write them through their store actions and log to the audit log.
 * This store keeps what is local to the Settings page: collapsed tree nodes
 * (the prototype's S.tc), the selected role and the role permission matrix
 * (the prototype's P2: Read / Create / Update / Delete per admin menu item).
 */
import { create } from "zustand";
import { useSettings, type SettingsRow } from "@/core/store/settings";
import { CMS_MODELS, useCms, type CmsKey, type CustomField } from "@/core/store/cms";
import { ACTOR, addLog } from "@/core/store/log";
import { NAV, navLabel } from "@/core/nav";
import { STANDARD, deleteStandardNode, saveStandardNode } from "./standard";
import { fieldsOf, nodesOf } from "./tables";
import type { Perm, PermKey, TreeNode } from "./types";

/* ---------- roles and access ---------- */

/** Rows of the permission matrix: every item of the admin menu. */
export const MENU = NAV.admin.flatMap((g) => g[1]);

/** Permission columns: key, header, button label. */
export const PK: [PermKey, string, string][] = [
  ["r", "read", "Read"],
  ["w", "write", "Create"],
  ["u", "update", "Update"],
  ["d", "delete", "Delete"],
];

const CONTENT = ["certificates", "logistics", "events", "news", "hunt"];

/** Default access of a role to an admin menu item (the prototype's p2 rules). */
export function defaultPerm(role: string, menu: string): Perm {
  const all = role === "Super admin" || (role === "Moderator" && menu !== "settings") || (role === "Content editor" && CONTENT.includes(menu));
  const read = role === "Analyst" ? ["dashboard", "map"].includes(menu) : true;
  return {
    r: read || all,
    w: all && !(role === "Moderator" && menu === "map"),
    u: all,
    d: (all && role !== "Moderator") || (role === "Moderator" && ["certificates", "chat"].includes(menu)),
  };
}

const permKey = (role: string, menu: string) => `${role}|${menu}`;
export const permOf = (perms: Record<string, Perm>, role: string, menu: string) => perms[permKey(role, menu)] ?? defaultPerm(role, menu);

/** Key of a tree node in the collapsed map. */
export const nodeKey = (table: string, id: string) => `${table}:${id}`;

interface SettingsPageState {
  /** Collapsed tree nodes by nodeKey (all nodes start open). */
  collapsed: Record<string, boolean>;
  /** Role selected on Roles and access ("" = the first role). */
  role: string;
  /** Permission overrides by "role|menu"; missing entries use defaultPerm. */
  perms: Record<string, Perm>;
  /** Bumped when a protected CMS field is renamed (static model metadata). */
  schemaRev: number;
  toggleNode: (key: string) => void;
  setCollapsed: (keys: string[], collapsed: boolean) => void;
  setRole: (role: string) => void;
  setAccess: (perms: Record<string, Perm>, role?: string) => void;
  bumpSchema: () => void;
}

export const useSettingsPage = create<SettingsPageState>()((set) => ({
  collapsed: {},
  role: "",
  perms: {},
  schemaRev: 0,
  toggleNode: (key) => set((s) => ({ collapsed: { ...s.collapsed, [key]: !s.collapsed[key] } })),
  setCollapsed: (keys, v) =>
    set((s) => {
      const c = { ...s.collapsed };
      for (const k of keys) c[k] = v;
      return { collapsed: c };
    }),
  setRole: (role) => set({ role }),
  setAccess: (perms, role) => set((s) => ({ perms, role: role ?? s.role })),
  bumpSchema: () => set((s) => ({ schemaRev: s.schemaRev + 1 })),
}));

const tablesNow = () => useSettings.getState().tables;
const setRows = (table: string, rows: SettingsRow[]) => useSettings.getState().setRows(table, rows);

/* ---------- flat tables ---------- */

/** Creates (i = -1) or updates row i of a flat table. */
export function saveRow(table: string, i: number, o: SettingsRow) {
  const M = tablesNow()[table];
  // ucode: POST /v2/items/{table} (new) or PUT /v2/items/{table}/{id} (edit)
  setRows(table, i > -1 ? M.r.map((r, j) => (j === i ? { ...r, ...o } : r)) : [...M.r, o]);
  addLog(ACTOR.admin, `${i > -1 ? "Edited" : "Added"} “${String(o[fieldsOf(M)[0][0]] ?? "")}” in ${M.l}`);
}

/** Deletes row i of a flat table (the prototype does not log this). */
export function deleteRow(table: string, i: number) {
  // ucode: DELETE /v2/items/{table}/{id}
  setRows(
    table,
    tablesNow()[table].r.filter((_, j) => j !== i)
  );
}

/* ---------- tree tables ---------- */

/** Next free node id ("n" + number) across all tree tables (the prototype's tid). */
function nextNodeId() {
  let max = 0;
  for (const t of Object.values(tablesNow()))
    if (t.tree)
      for (const r of t.r) {
        const n = Number(String(r.id ?? "").replace(/^n/, ""));
        if (n > max) max = n;
      }
  return "n" + (max + 1);
}

/** Number of nodes nested inside a node (all levels). */
export function countNested(nodes: TreeNode[], id: string): number {
  return nodes.filter((x) => x.p === id).reduce((a, x) => a + 1 + countNested(nodes, x.id), 0);
}

/**
 * Saves a tree node: edits node.id, or adds a node of `type` under node.p after its last sibling.
 * Resolves to false when the change was refused (only the audit standard, which is kept in the backend, can refuse).
 */
export async function saveNode(table: string, node: { id?: string; p: string | null; type: string }, o: Record<string, string | number>): Promise<boolean> {
  if (table === STANDARD) {
    const ok = await saveStandardNode(node, o);
    if (ok && !node.id && node.p) useSettingsPage.getState().setCollapsed([nodeKey(table, node.p)], false);
    return ok;
  }
  const M = tablesNow()[table];
  const nodes = nodesOf(M);
  if (node.id) {
    // ucode: PUT /v2/items/{table}/{id}
    setRows(table, nodes.map((x) => (x.id === node.id ? { ...x, ...o } : x)) as unknown as SettingsRow[]);
  } else {
    const nn = { id: nextNodeId(), p: node.p, type: node.type, ...o } as TreeNode;
    let at = nodes.length;
    for (let i = nodes.length - 1; i >= 0; i--)
      if ((nodes[i].p ?? null) === nn.p) {
        at = i + 1;
        break;
      }
    const next = [...nodes];
    next.splice(at, 0, nn);
    // ucode: POST /v2/items/{table} (parent_id = p)
    setRows(table, next as unknown as SettingsRow[]);
    if (nn.p) useSettingsPage.getState().setCollapsed([nodeKey(table, nn.p)], false);
  }
  addLog(ACTOR.admin, `${node.id ? "Edited" : "Added"} ${node.type.toLowerCase()} “${String(o.n)}” in ${M.l}`);
  return true;
}

/** Deletes a node with everything nested inside it. Resolves to false when it was refused (see saveNode). */
export async function deleteNode(table: string, id: string): Promise<boolean> {
  if (table === STANDARD) return deleteStandardNode(id);
  const M = tablesNow()[table];
  const nodes = nodesOf(M);
  const kill = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const x of nodes)
      if (x.p && kill.has(x.p) && !kill.has(x.id)) {
        kill.add(x.id);
        grew = true;
      }
  }
  const name = nodes.find((x) => x.id === id)?.n ?? "";
  // ucode: DELETE /v2/items/{table}/{id} (nested rows cascade)
  setRows(table, nodes.filter((x) => !kill.has(x.id)) as unknown as SettingsRow[]);
  addLog(ACTOR.admin, `Deleted “${name}” from ${M.l}`);
  return true;
}

/** Collapses every branch when any is open, otherwise expands all (the prototype's tAll). */
export function toggleAll(table: string) {
  const nodes = nodesOf(tablesNow()[table]);
  const parents = nodes.filter((n) => nodes.some((c) => c.p === n.id));
  const { collapsed, setCollapsed } = useSettingsPage.getState();
  const anyOpen = parents.some((n) => !collapsed[nodeKey(table, n.id)]);
  setCollapsed(
    parents.map((n) => nodeKey(table, n.id)),
    anyOpen
  );
}

/* ---------- roles and access ---------- */

/** Toggles one permission; Create/Update/Delete turn Read on, Read off turns the others off. */
export function togglePerm(role: string, menu: string, k: PermKey) {
  const { perms, setAccess } = useSettingsPage.getState();
  const P = { ...permOf(perms, role, menu) };
  P[k] = !P[k];
  if (k !== "r" && P[k]) P.r = true;
  if (k === "r" && !P.r) P.w = P.u = P.d = false;
  // ucode: PUT /v2/items/role_permissions (role, menu, r, w, u, d)
  setAccess({ ...perms, [permKey(role, menu)]: P });
  addLog(ACTOR.admin, `${role}: ${PK.find((p) => p[0] === k)![1]} ${P[k] ? "on" : "off"} for ${navLabel("admin", menu)}`);
}

/** Creates (i = -1, access copied from `copyFrom` or read only) or edits role i; a rename moves its access and users. */
export function saveRole(i: number, n: string, d: string, copyFrom: string) {
  const t = tablesNow();
  const roles = t.roles.r;
  const { perms, role, setAccess } = useSettingsPage.getState();
  const next = { ...perms };
  if (i > -1) {
    const old = String(roles[i].n ?? "");
    // ucode: PUT /v2/items/roles/{id}
    setRows(
      "roles",
      roles.map((r, j) => (j === i ? { n, d } : r))
    );
    if (old !== n) {
      for (const x of MENU) {
        next[permKey(n, x.key)] = permOf(perms, old, x.key);
        delete next[permKey(old, x.key)];
      }
      // ucode: PUT /v2/items/staff_users (role renamed)
      setRows(
        "users",
        t.users.r.map((u) => (u.role === old ? { ...u, role: n } : u))
      );
      setAccess(next, role === old ? n : role);
    }
  } else {
    // ucode: POST /v2/items/roles + role_permissions rows
    setRows("roles", [...roles, { n, d }]);
    for (const x of MENU) next[permKey(n, x.key)] = copyFrom ? { ...permOf(perms, copyFrom, x.key) } : { r: true, w: false, u: false, d: false };
    setAccess(next, n);
  }
  addLog(ACTOR.admin, `${i > -1 ? "Edited" : "Created"} role ${n}`);
}

/** Deletes role i; its users move to Analyst. */
export function deleteRole(i: number) {
  const t = tablesNow();
  const name = String(t.roles.r[i]?.n ?? "");
  // ucode: DELETE /v2/items/roles/{id}
  setRows(
    "roles",
    t.roles.r.filter((_, j) => j !== i)
  );
  // ucode: PUT /v2/items/staff_users (role → Analyst)
  setRows(
    "users",
    t.users.r.map((u) => (u.role === name ? { ...u, role: "Analyst" } : u))
  );
  const { perms, role, setAccess } = useSettingsPage.getState();
  const next = { ...perms };
  for (const x of MENU) delete next[permKey(name, x.key)];
  setAccess(next, role === name ? "" : role);
  addLog(ACTOR.admin, `Deleted role ${name}`);
}

/* ---------- custom fields ---------- */

/**
 * Renames a protected field of a CMS model and sets "show in table". The
 * model schema is static metadata shared with the CMS lists, so it is edited
 * in place like the prototype did (CMS[k].f[i]); lists pick it up on render.
 */
export function saveCoreField(k: CmsKey, index: number, n: string, inTable: boolean) {
  const f = CMS_MODELS[k].f[index];
  // ucode: PUT the field label / show_in_table of the {k} table schema
  f[1] = n;
  f[4] = inTable ? 1 : 0;
  useSettingsPage.getState().bumpSchema();
  addLog(ACTOR.admin, `Edited field “${n}” in ${k}`);
}

/** Adds (at = "-1") or edits custom field `at` of a CMS model. */
export function saveCustomField(k: CmsKey, at: string, o: CustomField) {
  const { fields, setFields } = useCms.getState();
  const list = fields[k] || [];
  // ucode: POST / PUT the custom field definition of {k}
  setFields(k, at === "-1" ? [...list, o] : list.map((x, j) => (String(j) === at ? { ...x, ...o } : x)));
  addLog(ACTOR.admin, `${at === "-1" ? "Added" : "Edited"} field “${o.n}” in ${k}`);
}

/** Deletes custom field i of a CMS model. */
export function deleteCustomField(k: CmsKey, i: number) {
  const { fields, setFields } = useCms.getState();
  const list = fields[k] || [];
  const f = list[i];
  if (!f) return;
  // ucode: DELETE the custom field definition of {k}
  setFields(
    k,
    list.filter((_, j) => j !== i)
  );
  addLog(ACTOR.admin, `Deleted field “${f.n}” in ${k}`);
}
