"use client";
/**
 * Users & roles (/maker/team, /buyer/team): the people of the signed-in
 * user's own company.
 *
 * Everyone of the company sees the list and can correct their own name and
 * position. An administrator invites colleagues (the portal makes the account
 * and gives a link to pass on; it sends no email), makes a password link for
 * a colleague (their invite again, or a new password for someone who forgot
 * theirs and asked on the sign-in page), sets roles and removes people.
 *
 * Data: /api/team. Every change answers with the people as they are afterwards.
 */
import { useState } from "react";
import { TEAM_ROLES, TEAM_ROLE_NAME, TEAM_RULES, TEAM_STATE, type TeamDetails, type TeamInvite, type TeamRole, type TeamUser } from "@/data/team";
import { ApiError, api, messageOf, useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { initials, useAuth } from "@/core/store/auth";
import { refreshCounts } from "@/core/store/counts";
import { closeModal, openModal, toast, useTab } from "@/core/store/ui";
import { Icon, LoadError, Loading, ModalFrame, Page, Pill, Select } from "@/ui";
import { FormError, day } from "@/modules/companies/real";
import { showInvite } from "./links";

type Answer = TeamDetails & { invite?: TeamInvite };
type OnChanged = (team: TeamDetails) => void;

const ROLE_OPTIONS = TEAM_ROLES.map((r): [string, string] => [r, TEAM_ROLE_NAME[r]]).reverse();

/** Pencil icon of the "Edit" button. */
const EditIcon = () => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z" />
  </svg>
);

export default function TeamPage() {
  const { role } = useRoute();
  const { data, error, reload, setData } = useApi<TeamDetails>("/api/team");
  const [tab, setTab] = useTab("team", "users", ["users", "roles"]);

  if (!data)
    return (
      <Page live title="Users & roles">
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const full = data.users.length >= data.limit;
  return (
    <Page
      live
      title="Users & roles"
      sub="The people of your company on B2Tex. An administrator invites colleagues, sets their roles and removes people."
      actions={
        data.canManage ? (
          <button type="button" className="btn m" disabled={full} title={full ? messageOf(new ApiError(409, "too_many_users")) : undefined} onClick={() => openModal(<InviteDialog onChanged={setData} />)}>
            <Icon name="plus" /> Invite user
          </button>
        ) : null
      }
    >
      <div className="tabs">
        <button type="button" className={tab === "users" ? "on" : undefined} onClick={() => setTab("users")}>
          Users <span className="mut num">{data.users.length}</span>
        </button>
        <button type="button" className={tab === "roles" ? "on" : undefined} onClick={() => setTab("roles")}>
          Roles
        </button>
      </div>
      {tab === "roles" ? <Roles buyer={role === "buyer"} /> : <Users team={data} onChanged={setData} />}
    </Page>
  );
}

/* ---------- the people ---------- */

function Users({ team, onChanged }: { team: TeamDetails; onChanged: OnChanged }) {
  const [busy, setBusy] = useState("");

  /** A password link for a colleague: their invite again, or a new password. The earlier link stops working. */
  const newLink = async (u: TeamUser) => {
    if (busy) return;
    setBusy(u.id);
    try {
      const answer = await api<Answer>(`/api/team/${u.id}`, { body: { action: "link" } });
      onChanged(answer);
      refreshCounts(); // a request answered leaves the menu badge
      showInvite(answer.invite);
    } catch (e) {
      toast(messageOf(e));
    }
    setBusy("");
  };

  return (
    <>
      <div className="card p0">
        <div className="scroll">
          <table className="stack">
            <thead>
              <tr>
                <th>User</th>
                <th>Position</th>
                <th>Role</th>
                <th>Status</th>
                <th>Joined</th>
                <th className="r">
                  <span className="vh">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {team.users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <span className="pmenu">
                      <span className="nav0" data-noi18n>
                        {initials(u.name || u.email)}
                      </span>
                      <span>
                        <b data-noi18n>{u.name || u.email}</b>
                        {u.you ? (
                          <>
                            {" "}
                            <i className="pill nt" style={{ fontStyle: "normal" }}>
                              You
                            </i>
                          </>
                        ) : null}
                        <span className="sm mut" style={{ display: "block" }} data-noi18n>
                          {u.email}
                        </span>
                      </span>
                    </span>
                  </td>
                  <td>{u.position ? <bdi data-noi18n>{u.position}</bdi> : "—"}</td>
                  <td>
                    <Pill tone={u.role === "admin" ? "tq" : ""}>{TEAM_ROLE_NAME[u.role]}</Pill>
                  </td>
                  <td>
                    <Pill tone={TEAM_STATE[u.state][1]}>{TEAM_STATE[u.state][0]}</Pill>
                    {u.asked ? (
                      <div style={{ marginTop: 6 }}>
                        <Pill tone="wa">Asked for a new password</Pill>
                      </div>
                    ) : null}
                  </td>
                  <td>
                    {day(u.joinedAt)}
                    {u.invitedBy ? (
                      <div className="sm mut">
                        {"Invited by "}
                        <bdi data-noi18n>{u.invitedBy}</bdi>
                      </div>
                    ) : null}
                  </td>
                  <td className="r">
                    <span className="ctacts">
                      {team.canManage && !u.you ? (
                        <button type="button" className={u.asked ? "btn s m" : "btn s"} disabled={busy === u.id} onClick={() => newLink(u)}>
                          {u.state === "invited" ? "New invite link" : "Password link"}
                        </button>
                      ) : null}
                      {team.canManage || u.you ? (
                        <button type="button" className="ib" title="Edit" aria-label="Edit user" onClick={() => openModal(<EditDialog user={u} canManage={team.canManage} onChanged={onChanged} />)}>
                          <EditIcon />
                        </button>
                      ) : null}
                      {team.canManage && !u.you ? (
                        <button type="button" className="ib del" title="Remove" aria-label="Remove user" onClick={() => openModal(<RemoveDialog user={u} onChanged={onChanged} />)}>
                          <Icon name="trash" />
                        </button>
                      ) : null}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        {team.canManage ? `${team.users.length} of ${team.limit} users` : "Only an administrator of your company invites people and changes roles. You can change your own name and position."}
      </p>
    </>
  );
}

/* ---------- the two roles ---------- */

function Roles({ buyer }: { buyer: boolean }) {
  const roles: [TeamRole, string, string[]][] = [
    [
      "admin",
      "The company's first person is its administrator. There can be several.",
      ["Everything a member can do", "Invites colleagues and makes new invite links", "Makes a password link for a colleague who forgot theirs", "Sets roles and removes people", ...(buyer ? ["Changes the company's profile in My company"] : [])],
    ],
    ["member", "Everyone else of the company.", ["Works in every section of the panel", "Sees the company's people", "Changes their own name and position"]],
  ];
  return (
    <>
      <div className="g g2">
        {roles.map(([key, lead, can]) => (
          <div key={key} className="card">
            <div className="ch">
              <h3>{TEAM_ROLE_NAME[key]}</h3>
              <Pill tone={key === "admin" ? "tq" : ""}>{TEAM_ROLE_NAME[key]}</Pill>
            </div>
            <p className="mut" style={{ marginBottom: 10 }}>
              {lead}
            </p>
            <ul className="sm" style={{ paddingLeft: 18, display: "grid", gap: 6 }}>
              {can.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="sm mut" style={{ marginTop: 12 }}>
        A company always has at least one administrator. Roles of your own, with separate rights for each section, are not available yet.
      </p>
    </>
  );
}

/* ---------- dialogs ---------- */

function InviteDialog({ onChanged }: { onChanged: OnChanged }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [position, setPosition] = useState("");
  const [role, setRole] = useState<string>("member");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const invite = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const answer = await api<Answer>("/api/team", { body: { name, email, position, role } });
      onChanged(answer);
      toast("User added");
      // The link is shown once, in place of this form.
      if (answer.invite) showInvite(answer.invite);
      else closeModal();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title="Invite user"
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button type="button" className="btn m" disabled={busy} onClick={invite}>
            Invite user
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld">
          <label htmlFor="tm-name">
            Full name <em>*</em>
          </label>
          <input className="in" id="tm-name" maxLength={TEAM_RULES.nameMax} value={name} onChange={(e) => (setName(e.target.value), setError(""))} />
        </div>
        <div className="fld">
          <label htmlFor="tm-email">
            Email <em>*</em>
          </label>
          <input className="in" id="tm-email" type="email" inputMode="email" autoComplete="off" maxLength={200} value={email} onChange={(e) => (setEmail(e.target.value), setError(""))} />
        </div>
        <div className="fld">
          <label htmlFor="tm-position">Position</label>
          <input className="in" id="tm-position" maxLength={TEAM_RULES.positionMax} value={position} onChange={(e) => setPosition(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="tm-role">Role</label>
          <Select id="tm-role" value={role} onChange={setRole} options={ROLE_OPTIONS} />
        </div>
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        B2Tex sends no email. You get a link to pass on to the person; through it they set their password and sign in to your company.
      </p>
      <FormError text={error} />
    </ModalFrame>
  );
}

/** Name and position; an administrator also sets the role. */
function EditDialog({ user, canManage, onChanged }: { user: TeamUser; canManage: boolean; onChanged: OnChanged }) {
  const [name, setName] = useState(user.name);
  const [position, setPosition] = useState(user.position);
  const [role, setRole] = useState<string>(user.role);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      onChanged(await api<TeamDetails>(`/api/team/${user.id}`, { body: { action: "update", name, position, ...(canManage ? { role } : {}) } }));
      closeModal();
      toast("Saved");
      // The top bar shows the signed-in person's name and position.
      if (user.you) void useAuth.getState().load();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title={user.you ? "Your details" : "Edit user"}
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button type="button" className="btn m" disabled={busy} onClick={save}>
            Save
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld">
          <label htmlFor="te-name">
            Full name <em>*</em>
          </label>
          <input className="in" id="te-name" maxLength={TEAM_RULES.nameMax} value={name} onChange={(e) => (setName(e.target.value), setError(""))} />
        </div>
        <div className="fld">
          <label htmlFor="te-position">Position</label>
          <input className="in" id="te-position" maxLength={TEAM_RULES.positionMax} value={position} onChange={(e) => setPosition(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="te-email">Email</label>
          <input className="in" id="te-email" value={user.email} readOnly disabled />
        </div>
        {canManage ? (
          <div className="fld">
            <label htmlFor="te-role">Role</label>
            <Select id="te-role" value={role} onChange={(v) => (setRole(v), setError(""))} options={ROLE_OPTIONS} />
          </div>
        ) : null}
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        The email is the sign-in and cannot be changed here.
      </p>
      <FormError text={error} />
    </ModalFrame>
  );
}

function RemoveDialog({ user, onChanged }: { user: TeamUser; onChanged: OnChanged }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    try {
      onChanged(await api<TeamDetails>(`/api/team/${user.id}`, { method: "DELETE" }));
      closeModal();
      toast("User removed");
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title="Remove user"
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button type="button" className="btn r" disabled={busy} onClick={remove}>
            Remove user
          </button>
        </>
      }
    >
      <p style={{ marginBottom: 8 }}>
        <b data-noi18n>{user.name || user.email}</b>
        {" · "}
        <bdi data-noi18n>{user.email}</bdi>
      </p>
      <p className="mut">They lose access at once and cannot sign in any more. What they did stays in the history under their name.</p>
      <FormError text={error} />
    </ModalFrame>
  );
}
