"use client";
/**
 * Admin → Waitlist (/admin/waitlist, /admin/waitlist/{id}): applications from
 * the landing page's sign-up form. The moderator marks an applicant as
 * contacted, rejects with a comment, or approves. Approving creates the company
 * and the person's account and gives an invite link to send to them.
 *
 * Data: GET/POST /api/admin/waitlist (ucode table `waitlist`).
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import type { Application } from "@/data/backend";
import { api, messageOf, useApi } from "@/core/api";
import { refreshCounts } from "@/core/store/counts";
import { navLabel } from "@/core/nav";
import { useRoute } from "@/core/route";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { KvCard, ListView, LoadError, Loading, ModalFrame, Page, Pill, RecordPage, type ListConfig } from "@/ui";
import { fd } from "@/lib/format";
import { initials } from "@/core/store/auth";

const STATUS: Record<Application["status"], [string, string]> = {
  new: ["New", "wa"],
  contacted: ["Contacted", ""],
  approved: ["Approved", "ok"],
  rejected: ["Rejected", "no"],
};
const roleName = (a: Application) => (a.role === "buyer" ? "Buyer" : "Manufacturer");
const titleOf = (a: Application) => a.company || a.name || a.email;
const day = (iso: string) => (iso ? fd(iso.slice(0, 10)) : "—");

type Answer = { application: Application; inviteUrl?: string | null; mailed?: boolean };

export default function AdminWaitlist() {
  const { rest } = useRoute();
  const { data, error, reload } = useApi<{ applications: Application[] }>("/api/admin/waitlist");
  const items = data?.applications;
  const config = useMemo<ListConfig<Application>>(
    () => ({
      key: "awaitlist",
      items: items ?? [],
      // A company or a person, as typed in the form: never translated.
      title: (x) => <bdi data-noi18n>{titleOf(x)}</bdi>,
      titleText: titleOf,
      titleTyped: true,
      sub: (x) => `${roleName(x)} · ${x.name || x.email}`,
      status: (x) => <Pill tone={STATUS[x.status][1]}>{STATUS[x.status][0]}</Pill>,
      tone: (x) => STATUS[x.status][1],
      group: (x) => STATUS[x.status][0],
      groups: ["New", "Contacted", "Approved", "Rejected"],
      date: (x) => x.createdAt.slice(0, 10),
      dateLabel: "Applied",
      empty: "No applications yet. They appear here when someone fills in the form on the website.",
      cardKv: (x) => [
        ["Role", roleName(x)],
        ["Contact", <bdi key="c" data-noi18n>{x.name || x.email}</bdi>],
      ],
      cols: [
        {
          label: "Company",
          typed: true,
          hideInDetail: true,
          text: (x) => `${titleOf(x)} ${x.email}`,
          render: (x) => (
            <>
              <b data-noi18n>{titleOf(x)}</b>
              <div className="sm mut" data-noi18n>
                {x.email}
              </div>
            </>
          ),
        },
        { label: "Role", render: (x) => <Pill tone={x.role === "buyer" ? "" : "ok"}>{roleName(x)}</Pill>, text: roleName },
        { label: "Contact", typed: true, render: (x) => <bdi data-noi18n>{x.name || "—"}</bdi>, text: (x) => x.name },
        { label: "Category", render: (x) => x.category || "—" },
        { label: "Country", render: (x) => (x.role === "buyer" ? x.country || "—" : "Uzbekistan") },
        { label: "Applied", render: (x) => day(x.createdAt) },
        { label: "Status", render: (x) => <Pill tone={STATUS[x.status][1]}>{STATUS[x.status][0]}</Pill>, text: (x) => STATUS[x.status][0] },
      ],
    }),
    [items]
  );

  if (rest[0]) return <ApplicationPage key={rest[0]} id={rest[0]} onChanged={reload} />;
  return (
    <Page
      live
      title="Waitlist"
      sub="Applications from the website. Approve one to create the company and the person’s account; they then set a password through an invite link."
    >
      {items ? <ListView config={config} /> : error ? <LoadError error={error} reload={reload} /> : <Loading kind="list" />}
    </Page>
  );
}

function ApplicationPage({ id, onChanged }: { id: string; onChanged: () => void }) {
  const { role, view, link } = useRoute();
  const { data, error, reload, setData } = useApi<Answer>(`/api/admin/waitlist/${encodeURIComponent(id)}`);
  const [busy, setBusy] = useState(false);
  const back = link("waitlist");
  const backLabel = navLabel(role, view);

  if (!data)
    return (
      <Page
        live
        eyebrow={
          <Link className="back" href={back}>
            {`← ${backLabel}`}
          </Link>
        }
        title="Application"
      >
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const a = data.application;
  const [st, tone] = STATUS[a.status];
  const open = a.status === "new" || a.status === "contacted";

  /** Runs a moderation action and shows its result. */
  const act = async (body: Record<string, unknown>, done: (r: Answer) => void) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api<Answer>(`/api/admin/waitlist/${encodeURIComponent(a.id)}`, { body });
      setData(r);
      onChanged();
      refreshCounts(); // the menu badge counts the applications that still wait
      done(r);
    } catch (e) {
      toast(messageOf(e));
    }
    setBusy(false);
  };

  const showAccount = (r: Answer) =>
    openModal(r.inviteUrl ? <InviteDialog email={r.application.email} url={r.inviteUrl} mailed={r.mailed} /> : <ExistingAccountDialog email={r.application.email} mailed={r.mailed} />);

  const approve = () =>
    openModal(
      <ModalFrame
        title="Approve the application"
        footer={
          <>
            <button type="button" className="btn" onClick={closeModal}>
              Cancel
            </button>
            <button
              type="button"
              className="btn m"
              onClick={() => {
                closeModal();
                void act({ action: "approve" }, showAccount);
              }}
            >
              Approve
            </button>
          </>
        }
      >
        <p className="mut">This creates the company and an account for the applicant. It cannot be undone from here.</p>
        <KvCard
          title="What is created"
          rows={[
            ["Company", <bdi key="c" data-noi18n>{titleOf(a)}</bdi>],
            ["Panel", roleName(a)],
            ["Account", <bdi key="e" data-noi18n>{a.email}</bdi>],
          ]}
        />
      </ModalFrame>
    );

  const reject = () => openModal(<RejectDialog onReject={(comment) => act({ action: "reject", comment }, () => toast("Rejected"))} />);

  const account =
    a.status !== "approved" ? null : a.account === "existing" ? (
      <div className="note i">
        This email already had a ucode account, so no password was set here. The person signs in with the password they already have.
      </div>
    ) : a.activated ? (
      <div className="note ok">The person has set a password and can sign in.</div>
    ) : (
      <div className="note">
        <div>
          <b>Waiting for the person to set a password</b>
          <span>The invite link works once and for 7 days. Making a new link turns the earlier one off.</span>
        </div>
        <button type="button" className="btn s" disabled={busy} onClick={() => act({ action: "invite" }, showAccount)}>
          Create new link
        </button>
      </div>
    );

  return (
    <RecordPage
      live
      tabKey="awaitlist"
      back={back}
      backLabel={backLabel}
      avatar={<bdi data-noi18n>{initials(titleOf(a))}</bdi>}
      title={<bdi data-noi18n>{titleOf(a)}</bdi>}
      badges={
        <>
          <Pill tone={a.role === "buyer" ? "" : "ok"}>{roleName(a)}</Pill> <Pill tone={tone}>{st}</Pill>
        </>
      }
      meta={[
        ["user", <bdi key="n" data-noi18n>{a.name || "—"}</bdi>],
        ["send", <bdi key="e" data-noi18n>{a.email}</bdi>],
        ["event", `Applied ${day(a.createdAt)}`],
      ]}
      actions={
        open ? (
          <>
            {a.status === "new" ? (
              <button type="button" className="btn" disabled={busy} onClick={() => act({ action: "contacted" }, () => toast("Marked as contacted"))}>
                Mark as contacted
              </button>
            ) : null}
            <button type="button" className="btn m" disabled={busy} onClick={approve}>
              Approve
            </button>
            <button type="button" className="btn r" disabled={busy} onClick={reject}>
              Reject
            </button>
          </>
        ) : null
      }
      tabs={[
        {
          id: "app",
          label: "Application",
          content: (
            <>
              {account}
              {a.status === "rejected" ? (
                <div className="note">
                  <div>
                    <b>Rejected</b>
                    <bdi data-noi18n>{a.comment}</bdi>
                  </div>
                </div>
              ) : null}
              <KvCard
                title="Application data"
                rows={[
                  ["Company", <bdi key="c" data-noi18n>{a.company || "—"}</bdi>],
                  ["Full name", <bdi key="n" data-noi18n>{a.name || "—"}</bdi>],
                  ["Email", <bdi key="e" data-noi18n>{a.email}</bdi>],
                  ["Phone or Telegram", <bdi key="p" data-noi18n>{a.phone || "—"}</bdi>],
                  ["Role", roleName(a)],
                  [a.role === "buyer" ? "Wants to buy" : "Main category", a.category || "—"],
                  ...(a.role === "buyer"
                    ? ([
                        ["Country", <bdi key="co" data-noi18n>{a.country || "—"}</bdi>],
                        ["Typical order size", a.volume || "—"],
                      ] as [string, React.ReactNode][])
                    : ([["Exports today", a.exportsNow || "—"]] as [string, React.ReactNode][])),
                  ["Language", (a.lang || "en").toUpperCase()],
                  ["Applied", day(a.createdAt)],
                ]}
              />
              {a.status === "approved" || a.status === "rejected" ? (
                <KvCard
                  title="Decision"
                  rows={[
                    ["Status", st],
                    ["Decided", day(a.decidedAt)],
                    ["Decided by", <bdi key="d" data-noi18n>{a.decidedBy || "—"}</bdi>],
                    ...(a.organisation
                      ? ([
                          [
                            "Company created",
                            a.role === "maker" && a.organisation.code ? (
                              <Link key="o" href={link("manufacturers", a.organisation.code)} data-noi18n>
                                {`${a.organisation.name} · ${a.organisation.code}`}
                              </Link>
                            ) : (
                              <bdi key="o" data-noi18n>{`${a.organisation.name} · ${a.organisation.code}`}</bdi>
                            ),
                          ],
                        ] as [string, React.ReactNode][])
                      : []),
                  ]}
                />
              ) : null}
            </>
          ),
        },
      ]}
    />
  );
}

/** Rejection needs a comment; it is kept with the application. */
function RejectDialog({ onReject }: { onReject: (comment: string) => void }) {
  const [comment, setComment] = useState("");
  return (
    <ModalFrame
      title="Reject the application"
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button
            type="button"
            className="btn r"
            onClick={() => {
              if (!comment.trim()) return toast("Write a comment first.");
              closeModal();
              onReject(comment.trim());
            }}
          >
            Reject
          </button>
        </>
      }
    >
      <div className="fld">
        <label htmlFor="wl-c">
          Reason <em>*</em>
        </label>
        <textarea className="in" id="wl-c" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Why the application is not accepted" />
      </div>
    </ModalFrame>
  );
}

/** The invite link of a new account, to be sent to the person by email. */
function InviteDialog({ email, url, mailed }: { email: string; url: string; mailed?: boolean }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {
      (document.getElementById("wl-link") as HTMLInputElement | null)?.select();
      toast("Select the link and copy it");
    }
  };
  return (
    <ModalFrame
      title={mailed ? "Invite sent" : "Send the invite link"}
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Close
          </button>
          <button type="button" className="btn m" onClick={copy}>
            Copy link
          </button>
        </>
      }
    >
      <p className="mut" style={{ marginBottom: 12 }}>
        {mailed ? "We emailed this link to the person. They set their password through it. It works once and for 7 days." : "The account is ready. The person sets their password through this link. It works once and for 7 days."}
      </p>
      <div className="fld">
        <label htmlFor="wl-link">Invite link</label>
        <input className="in" id="wl-link" readOnly value={url} onFocus={(e) => e.currentTarget.select()} data-noi18n />
      </div>
      <div className="note" style={{ marginTop: 12 }}>
        <div>
          <b>{mailed ? "Sent to" : "Send it only to this email address"}</b>
          <bdi data-noi18n>{email}</bdi>
        </div>
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        {mailed ? "If the letter does not arrive, copy the link and send it yourself. " : null}
        Whoever opens the link gets the account. The link is not shown again: if it is lost, make a new one on this page.
      </p>
    </ModalFrame>
  );
}

function ExistingAccountDialog({ email, mailed }: { email: string; mailed?: boolean }) {
  return (
    <ModalFrame
      title="Approved"
      footer={
        <button type="button" className="btn m" onClick={closeModal}>
          Close
        </button>
      }
    >
      <p className="mut">
        This email already has a ucode account, so no invite link is needed. The person signs in to B2Tex with the password they already have.
        {mailed ? " We emailed them how to sign in." : null}
      </p>
      <div className="note" style={{ marginTop: 12 }}>
        <bdi data-noi18n>{email}</bdi>
      </div>
    </ModalFrame>
  );
}
