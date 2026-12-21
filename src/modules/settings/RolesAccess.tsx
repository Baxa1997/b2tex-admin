"use client";
/**
 * Settings → System → Roles and access (the prototype's rolesPage, prole,
 * ptg, roleEdit, roleSave, roleDel, roleDelOk, utypes): staff roles as tabs
 * and a Read / Create / Update / Delete matrix per admin menu item.
 * Roles are the "roles" settings table; access is kept in the module store.
 */
import { useState } from "react";
import { useSettingsRows } from "@/core/store/settings";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { Icon, ModalFrame, SimpleTable } from "@/ui";
import { focusField } from "./FormFields";
import { EditIcon } from "./icons";
import { MENU, PK, deleteRole, permOf, saveRole, togglePerm, useSettingsPage } from "./store";

export function RolesAccess() {
  const roles = useSettingsRows("roles");
  const sel = useSettingsPage((s) => s.role);
  const perms = useSettingsPage((s) => s.perms);
  const setRole = useSettingsPage((s) => s.setRole);
  const cur = roles.some((r) => r.n === sel) ? sel : String(roles[0]?.n ?? "");
  const desc = String(roles.find((r) => r.n === cur)?.d ?? "");

  return (
    <>
      <div className="lbar" style={{ marginBottom: 14 }}>
        <div>
          <h3>Roles and access</h3>
          <p className="sm mut" style={{ marginTop: 4 }}>
            {desc}
          </p>
        </div>
        <span style={{ marginLeft: "auto" }}></span>
        <button className="btn" type="button" onClick={() => openModal(<UserTypes />)}>
          <Icon name="users" /> User types
        </button>
        <button className="btn m" type="button" onClick={() => openModal(<RoleDialog i={-1} />)}>
          <Icon name="plus" /> Create role
        </button>
      </div>
      <div className="rtabs" role="tablist">
        {roles.map((r, i) => {
          const n = String(r.n ?? "");
          const on = n === cur;
          return (
            <div key={n} className={on ? "rtab on" : "rtab"}>
              <button type="button" role="tab" aria-selected={on} onClick={() => setRole(n)}>
                {n}
              </button>
              <span className="rti">
                <button className="ib" type="button" aria-label={`Edit role ${n}`} title="Edit" onClick={() => openModal(<RoleDialog i={i} />)}>
                  <EditIcon />
                </button>
                {i ? (
                  <button className="ib del" type="button" aria-label={`Delete role ${n}`} title="Delete" onClick={() => openModal(<RoleDeleteDialog i={i} />)}>
                    <Icon name="trash" />
                  </button>
                ) : null}
              </span>
            </div>
          );
        })}
      </div>
      <div className="card p0" style={{ marginTop: 14 }}>
        <p className="sm mut" style={{ padding: "14px 18px 4px" }}>
          Rows come from the admin menu. New menu items start with read access.
        </p>
        <div className="scroll">
          <table className="stack pt">
            <thead>
              <tr>
                <th>Menu</th>
                {PK.map((p) => (
                  <th key={p[0]} className="c">
                    {p[1]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MENU.map((x) => {
                const P = permOf(perms, cur, x.key);
                return (
                  <tr key={x.key}>
                    <td data-l="Menu">
                      <span className="pmenu">
                        <Icon name={x.icon} />
                        <b>{x.label}</b>
                      </span>
                    </td>
                    {PK.map(([k, h, lab]) => (
                      <td key={k} className="c" data-l={h}>
                        <button type="button" className={P[k] ? "ptg on" : "ptg"} aria-pressed={P[k]} aria-label={`${lab} · ${x.label}`} onClick={() => togglePerm(cur, x.key, k)}>
                          {lab}
                        </button>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

const USER_TYPES: [string, string, string][] = [
  ["Buyer", "Buyer panel", "International clients who buy from Uzbekistan"],
  ["Seller", "Manufacturer panel", "Factories that sell and export"],
  ["Moderator", "Admin panel", "B2Tex staff; access set by the roles on this page"],
];

function UserTypes() {
  return (
    <ModalFrame
      title="User types"
      footer={
        <button className="btn m" type="button" onClick={closeModal}>
          Done
        </button>
      }
    >
      <SimpleTable
        cols={[
          { label: "Type", render: (r: [string, string, string]) => <b>{r[0]}</b> },
          { label: "Panel", render: (r) => r[1] },
          { label: "Who", render: (r) => r[2] },
        ]}
        rows={USER_TYPES}
      />
    </ModalFrame>
  );
}

/** Create (i = -1) or edit role i. */
function RoleDialog({ i }: { i: number }) {
  const roles = useSettingsRows("roles");
  const [r] = useState(() => (i > -1 ? roles[i] : undefined));
  const [n, setN] = useState(String(r?.n ?? ""));
  const [d, setD] = useState(String(r?.d ?? ""));
  const [copy, setCopy] = useState("");

  const save = () => {
    const name = n.trim();
    if (!name) {
      focusField("ro-n");
      toast("Name is required");
      return;
    }
    if (roles.some((x, j) => x.n === name && j !== i)) {
      focusField("ro-n");
      toast("This role already exists");
      return;
    }
    saveRole(i, name, d.trim(), copy);
    closeModal();
    toast(i > -1 ? "Role saved" : "Role created");
  };

  return (
    <ModalFrame
      title={i > -1 ? "Edit role" : "Create role"}
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" onClick={save}>
            {i > -1 ? "Save" : "Create role"}
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld w">
          <label htmlFor="ro-n">
            Name <em>*</em>
          </label>
          <input className="in" id="ro-n" value={n} onChange={(e) => setN(e.target.value)} />
        </div>
        <div className="fld w">
          <label htmlFor="ro-d">Description</label>
          <input className="in" id="ro-d" value={d} onChange={(e) => setD(e.target.value)} />
        </div>
        {i > -1 ? null : (
          <div className="fld w">
            <label htmlFor="ro-c">Copy access from</label>
            <select className="in" id="ro-c" value={copy} onChange={(e) => setCopy(e.target.value)}>
              <option value="">Read only</option>
              {roles.map((x) => (
                <option key={String(x.n)} value={String(x.n)}>
                  {String(x.n)}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </ModalFrame>
  );
}

function RoleDeleteDialog({ i }: { i: number }) {
  const roles = useSettingsRows("roles");
  const users = useSettingsRows("users");
  const [info] = useState(() => {
    const name = String(roles[i]?.n ?? "");
    return { name, u: users.filter((x) => x.role === name).length };
  });
  return (
    <ModalFrame
      title="Delete role?"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button
            className="btn r"
            type="button"
            onClick={() => {
              deleteRole(i);
              closeModal();
              toast("Deleted");
            }}
          >
            Delete
          </button>
        </>
      }
    >
      <p className="mut">{`“${info.name}” will be removed.${info.u ? ` ${info.u} ${info.u === 1 ? "user moves" : "users move"} to Analyst.` : ""}`}</p>
    </ModalFrame>
  );
}
