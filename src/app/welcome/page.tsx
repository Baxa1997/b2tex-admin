"use client";
/**
 * Set a password through a link (/welcome?token=...): the first one, through
 * an invite link from a B2Tex moderator or from an administrator of the
 * person's company, or a new one after "Forgot your password?".
 * GET /api/invite says who the link is for; POST /api/invite sets the password,
 * uses up the link and signs the person in.
 */
import { useEffect, useState } from "react";
import { isRole } from "@/data/types";
import { Loading } from "@/ui/Async";
import { LangMenu } from "@/ui/LangMenu";

type Invite = { name: string; email: string; company: string; role: string | null; reset?: boolean; passwordMin: number };

const MESSAGES: Record<string, string> = {
  invite_invalid: "This link is no longer valid. Ask B2Tex for a new one.",
  password_short: "The password must be at least 8 characters long.",
  password_long: "The password is too long.",
  password_is_email: "The password must not be your email address.",
  rate_limited: "Too many attempts. Try again in a few minutes.",
  blocked: "This account is blocked. Contact B2Tex support.",
  unavailable: "The server did not answer. Try again shortly.",
};

export default function WelcomePage() {
  const [token, setToken] = useState("");
  const [invite, setInvite] = useState<Invite | null>(null);
  /** loading | ready | invalid (link dead) | error (server unreachable) */
  const [state, setState] = useState<"loading" | "ready" | "invalid" | "error">("loading");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("token") ?? "";
    setToken(t);
    if (!t) return setState("invalid");
    fetch(`/api/invite?token=${encodeURIComponent(t)}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (res.ok && data?.ok) {
          setInvite(data as Invite);
          setState("ready");
        } else setState(res.status === 410 || res.status === 400 ? "invalid" : "error");
      })
      .catch(() => setState("error"));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !invite) return;
    if (password.length < invite.passwordMin) return setError(MESSAGES.password_short);
    if (password !== repeat) return setError("The two passwords are not the same.");
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/invite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, password }) });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; role?: string; error?: string } | null;
      if (res.ok && data?.ok && data.role && isRole(data.role)) {
        window.location.assign(`/${data.role}`);
        return; // keep the button busy while the panel loads
      }
      if (data?.error === "invite_invalid") setState("invalid");
      else setError(MESSAGES[data?.error ?? ""] || MESSAGES.unavailable);
    } catch {
      setError(MESSAGES.unavailable);
    }
    setBusy(false);
  };

  return (
    <div className="login">
      <form className="card login-card" onSubmit={submit} noValidate>
        <div className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/b2tex-logo.png" alt="" />
          <div>
            <b>b2tex</b>
            <small>The new standard of textile</small>
          </div>
        </div>
        {state === "loading" ? (
          <Loading kind="block" />
        ) : state === "invalid" ? (
          <>
            <h1>This link does not work</h1>
            <p className="mut">It was already used, was replaced by a newer one, or is older than 7 days. Ask an administrator of your company or B2Tex for a new link.</p>
            <a className="btn" href="/login">
              Go to sign-in
            </a>
          </>
        ) : state === "error" || !invite ? (
          <>
            <h1>Could not open the link</h1>
            <p className="mut">The server did not answer. Check your connection and try again.</p>
            <button className="btn m" type="button" onClick={() => window.location.reload()}>
              Try again
            </button>
          </>
        ) : (
          <>
            <h1>{invite.reset ? "Set a new password" : "Set your password"}</h1>
            <p className="mut">{invite.reset ? "Choose a new password for your B2Tex account. Your old password stops working once you save." : "Your B2Tex account is ready. Choose a password to sign in."}</p>
            <div className="kv" data-noi18n style={{ gridTemplateColumns: "1fr" }}>
              <div>
                <span>{invite.company || invite.name}</span>
                <b>{invite.email}</b>
              </div>
            </div>
            <div className="fld">
              <label htmlFor="pw1">New password</label>
              <input className="in" id="pw1" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <div className="sm mut">{`At least ${invite.passwordMin} characters.`}</div>
            </div>
            <div className="fld">
              <label htmlFor="pw2">Repeat the password</label>
              <input className="in" id="pw2" type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
            </div>
            {error ? (
              <p className="login-err" role="alert">
                {error}
              </p>
            ) : null}
            <button className="btn m" type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save and sign in"}
            </button>
          </>
        )}
        <div className="login-foot">
          <span />
          <LangMenu align="right" />
        </div>
      </form>
    </div>
  );
}
