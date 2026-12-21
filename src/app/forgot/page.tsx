"use client";
/**
 * "Forgot your password?" (/forgot). The portal sends no email, so this page
 * cannot mail a link: it leaves a request (POST /api/auth/forgot) that an
 * administrator of the person's company and B2Tex staff see, and one of them
 * passes on a link for setting a new password.
 *
 * The answer is the same whether or not the email has an account.
 */
import { useState } from "react";
import { useLang } from "@/i18n/lang";
import { LangMenu } from "@/ui/LangMenu";

const MESSAGES: Record<string, string> = {
  invalid: "Enter a valid work email",
  rate_limited: "Too many attempts. Try again in a few minutes.",
  unavailable: "The server did not answer. Try again shortly.",
};

export default function ForgotPage() {
  const lang = useLang((s) => s.lang);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  // The portal mails the link itself (email is set up); otherwise a person passes it on.
  const [byEmail, setByEmail] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError(MESSAGES.invalid);
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/forgot", { method: "POST", headers: { "Content-Type": "application/json", "X-Lang": lang }, body: JSON.stringify({ email: email.trim() }) });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; byEmail?: boolean } | null;
      if (res.ok && data?.ok) {
        setByEmail(data.byEmail === true);
        setSent(true);
      } else setError(MESSAGES[data?.error ?? ""] || MESSAGES.unavailable);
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
        {sent ? (
          <>
            <h1>{byEmail ? "Check your email" : "Your request is noted"}</h1>
            <p className="mut">
              {byEmail
                ? "If this email has a B2Tex account, we sent it a link for setting a new password. The link works once and for 7 days."
                : "If this email has a B2Tex account, an administrator of your company and B2Tex staff now see that you need a new password. One of them will send you a link for setting it."}
            </p>
            <div className="kv" data-noi18n style={{ gridTemplateColumns: "1fr" }}>
              <div>
                <b>{email.trim()}</b>
              </div>
            </div>
            <p className="sm mut">
              {byEmail
                ? "No letter after a few minutes? Look in the spam folder, or ask a colleague who administers your company on B2Tex: they make the link in Users & roles."
                : "B2Tex sends no automatic email. To be quicker, ask a colleague who administers your company on B2Tex: they make the link in Users & roles."}
            </p>
            <a className="btn" href="/login">
              Go to sign-in
            </a>
          </>
        ) : (
          <>
            <h1>Forgot your password?</h1>
            <p className="mut">Enter the email of your B2Tex account to get a link for setting a new password.</p>
            <div className="fld">
              <label htmlFor="email">Work email</label>
              <input className="in" id="email" type="email" autoComplete="username" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} data-noi18n />
            </div>
            {error ? (
              <p className="login-err" role="alert">
                {error}
              </p>
            ) : null}
            <button className="btn m" type="submit" disabled={busy}>
              {busy ? "Sending…" : "Ask for a new password"}
            </button>
          </>
        )}
        <div className="login-foot">
          {sent ? <span /> : <a href="/login">Go to sign-in</a>}
          <LangMenu align="right" />
        </div>
      </form>
    </div>
  );
}
