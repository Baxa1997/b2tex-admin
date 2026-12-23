"use client";
/**
 * Sign-in. Sends the email and password to /api/auth/login, which checks them
 * with ucode and sets the session cookie. The account decides which panel
 * opens (manufacturer, buyer or admin); there is nothing to choose here.
 */
import { useState } from "react";
import { isRole } from "@/data/types";
import { useLang } from "@/i18n/lang";
import { LangMenu } from "@/ui/LangMenu";

// A build without the setting links to the live website, so a deployment cannot point visitors at localhost.
const LANDING_URL = process.env.NEXT_PUBLIC_LANDING_URL || (process.env.NODE_ENV === "production" ? "https://b2tex.ucode.co" : "http://localhost:3000");

/** Error codes of /api/auth/login -> what the visitor reads. */
const MESSAGES: Record<string, string> = {
  invalid: "Enter your work email and password",
  credentials: "Wrong email or password",
  blocked: "This account is blocked. Contact B2Tex support.",
  rate_limited: "Too many attempts. Try again in a few minutes.",
  unavailable: "Sign-in is temporarily unavailable. Try again shortly.",
};

export default function LoginPage() {
  const lang = useLang((s) => s.lang);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Enter a valid work email");
    if (!password) return setError("Enter your password");
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; role?: string; error?: string } | null;
      if (res.ok && data?.ok && data.role && isRole(data.role)) {
        // Back to the page that asked for sign-in, if it is inside this user's panel.
        const next = new URLSearchParams(window.location.search).get("next") || "";
        window.location.assign(next.startsWith(`/${data.role}/`) ? next : `/${data.role}`);
        return; // keep the button busy while the panel loads
      }
      setError(MESSAGES[data?.error ?? ""] || MESSAGES.unavailable);
    } catch {
      setError(MESSAGES.unavailable);
    }
    setBusy(false);
  };

  return (
    <div className="login">
      <form className="card login-card" onSubmit={submit} noValidate>
        <a className="brand" href={LANDING_URL} aria-label="B2Tex home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/b2tex-logo.png" alt="" />
          <div>
            <b>b2tex</b>
            <small>The new standard of textile</small>
          </div>
        </a>
        <h1>Sign in to B2Tex</h1>
        <p className="mut">Use the email and password of your B2Tex account. Every account is verified by a B2Tex moderator.</p>
        <div className="fld">
          <label htmlFor="email">Work email</label>
          <input className="in" id="email" type="email" autoComplete="username" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} data-noi18n />
        </div>
        <div className="fld">
          <label htmlFor="pw">Password</label>
          <input className="in" id="pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error ? (
          <p className="login-err" role="alert">
            {error}
          </p>
        ) : null}
        <button className="btn m" type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <a className="sm" href="/forgot" style={{ justifySelf: "start" }}>
          Forgot your password?
        </a>
        <div className="login-foot">
          <a href={`${LANDING_URL}/${lang}#join`}>Create an account</a>
          <LangMenu align="right" />
        </div>
      </form>
    </div>
  );
}
