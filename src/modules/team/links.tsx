"use client";
/**
 * Password links, as the person who made one sees them: an invite link for
 * someone who has no password yet, or a link through which someone sets a new
 * one. When email is set up the portal has already sent the letter (`mailed`),
 * and the link is shown as a second way; otherwise whoever made the link passes
 * it on. Used by Users & roles, by Admin → Password requests and by the staff's
 * company cards.
 */
import { useState } from "react";
import type { PasswordRequest, TeamInvite } from "@/data/team";
import { api, messageOf } from "@/core/api";
import { refreshCounts } from "@/core/store/counts";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { ModalFrame } from "@/ui";

/** Shows what an invite or a password link answered with: the link to pass on, or that none is needed. */
export const showInvite = (invite: TeamInvite | undefined) => invite && openModal(invite.url ? <LinkDialog invite={invite} url={invite.url} /> : <ExistingAccountDialog invite={invite} />);

function LinkDialog({ invite, url }: { invite: TeamInvite; url: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {
      (document.getElementById("pl-link") as HTMLInputElement | null)?.select();
      toast("Select the link and copy it");
    }
  };
  return (
    <ModalFrame
      title={invite.mailed ? (invite.reset ? "Password link sent" : "Invite sent") : invite.reset ? "Send the password link" : "Send the invite link"}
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
        {invite.mailed
          ? invite.reset
            ? "We emailed the person a link for setting a new password. Their current password works until then. The link works once and for 7 days."
            : "We emailed this link to the person. They set their password through it. It works once and for 7 days."
          : invite.reset
            ? "The person sets a new password through this link. Their current password works until then. The link works once and for 7 days."
            : "The account is ready. The person sets their password through this link. It works once and for 7 days."}
      </p>
      <div className="fld">
        <label htmlFor="pl-link">{invite.reset ? "Password link" : "Invite link"}</label>
        <input className="in" id="pl-link" readOnly value={url} onFocus={(e) => e.currentTarget.select()} data-noi18n />
      </div>
      <div className="note" style={{ marginTop: 12 }}>
        <div>
          <b>{invite.mailed ? "Sent to" : "Send it only to this email address"}</b>
          <bdi data-noi18n>{invite.email}</bdi>
        </div>
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        {invite.mailed ? "If the letter does not arrive, copy the link and send it yourself. " : null}
        Whoever opens the link gets the account. The link is not shown again: if it is lost, make a new one on this page.
      </p>
    </ModalFrame>
  );
}

function ExistingAccountDialog({ invite }: { invite: TeamInvite }) {
  return (
    <ModalFrame
      title="User added"
      footer={
        <button type="button" className="btn m" onClick={closeModal}>
          Close
        </button>
      }
    >
      <p className="mut">
        This email already has a ucode account, so no invite link is needed. The person signs in to B2Tex with the password they already have.
        {invite.mailed ? " We emailed them how to sign in." : null}
      </p>
      <div className="note" style={{ marginTop: 12 }}>
        <bdi data-noi18n>{invite.email}</bdi>
      </div>
    </ModalFrame>
  );
}

/**
 * For B2Tex staff: makes a password link for any person of the portal and
 * shows it. `onDone` gets the requests that still wait.
 */
export function StaffLinkButton({ userId, className = "btn s", onDone }: { userId: string; className?: string; onDone?: (requests: PasswordRequest[]) => void }) {
  const [busy, setBusy] = useState(false);
  const make = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const answer = await api<{ requests: PasswordRequest[]; invite?: TeamInvite }>(`/api/admin/passwords/${userId}`, { body: { action: "link" } });
      onDone?.(answer.requests);
      refreshCounts();
      showInvite(answer.invite);
    } catch (e) {
      toast(messageOf(e));
    }
    setBusy(false);
  };
  return (
    <button type="button" className={className} disabled={busy} onClick={make}>
      Password link
    </button>
  );
}
