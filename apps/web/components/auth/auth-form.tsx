"use client";

import { useState, type FormEvent } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

function BrandMark() {
  return <span className="auth-brand-mark" aria-hidden="true"><span /></span>;
}

function FieldIcon({ name }: { name: "email" | "password" }) {
  return name === "email"
    ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5h17v11h-17zM4 7l8 6 8-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>
    : <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></svg>;
}

export function AuthForm({ register = false }: { register?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const title = register ? "Create your account" : "Welcome back";
  const subtitle = register ? "Start monitoring your APIs with confidence." : "Sign in to your API Watchdog account";

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(undefined);
    try {
      if (register) {
        const response = await fetch("/api/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
        if (!response.ok) throw new Error("register");
      }
      const result = await signIn("credentials", { redirect: false, email, password });
      if (result?.error) throw new Error("login");
      router.replace("/"); router.refresh();
    } catch {
      setError(register ? "Registration could not be completed. Use a valid email and a 12-character password." : "Invalid email or password.");
    } finally { setBusy(false); }
  }

  return <main className="auth-page">
    <section className="auth-showcase" aria-label="API Watchdog product overview">
      <div className="auth-showcase__content">
        <a className="auth-product" href="/login"><BrandMark /> <span>API WATCHDOG</span></a>
        <div className="auth-showcase__copy">
          <p className="auth-showcase__eyebrow">API MONITORING</p>
          <h1>Monitor your APIs.<br />Stay ahead of failures.</h1>
          <p>Track availability, response time, and endpoint health from one focused workspace.</p>
        </div>
        <div className="auth-visual" aria-hidden="true">
          <div className="auth-visual__topline"><span>LIVE MONITORING</span><strong>99.98%</strong></div>
          <div className="auth-visual__chart"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
          <div className="auth-visual__legend"><span><b className="auth-visual__dot auth-visual__dot--good" /> Operational</span><span><b className="auth-visual__dot auth-visual__dot--cyan" /> 184 ms avg.</span></div>
          <div className="auth-visual__rows"><p><span><b className="auth-visual__dot auth-visual__dot--good" /> Authentication API</span><strong>120 ms</strong></p><p><span><b className="auth-visual__dot auth-visual__dot--good" /> Payments Gateway</span><strong>248 ms</strong></p><p><span><b className="auth-visual__dot auth-visual__dot--cyan" /> Analytics API</span><strong>184 ms</strong></p></div>
        </div>
      </div>
    </section>
    <section className="auth-panel">
      <div className="auth-card">
        <div className="auth-card__heading"><p className="auth-card__eyebrow">{register ? "GET STARTED" : "SECURE ACCESS"}</p><h2>{title}</h2><p>{subtitle}</p></div>
        <form onSubmit={submit} className="auth-form" noValidate>
          <label className="auth-field"><span>Email address</span><span className="auth-input"><FieldIcon name="email" /><input aria-label="Email" type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" /></span></label>
          <label className="auth-field"><span>Password</span><span className="auth-input"><FieldIcon name="password" /><input aria-label="Password" type={passwordVisible ? "text" : "password"} minLength={12} required autoComplete={register ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" /><button type="button" className="auth-input__toggle" onClick={() => setPasswordVisible((visible) => !visible)} aria-label={passwordVisible ? "Hide password" : "Show password"} aria-pressed={passwordVisible}>{passwordVisible ? "Hide" : "Show"}</button></span>{register ? <small>Use at least 12 characters.</small> : null}</label>
          {error ? <p className="auth-error" role="alert">{error}</p> : null}
          <button className="auth-submit" disabled={busy}>{busy ? "Please wait…" : register ? "Create account" : "Sign in"}<span aria-hidden="true">→</span></button>
        </form>
        <p className="auth-card__switch">{register ? "Already have an account?" : "New to API Watchdog?"} <a href={register ? "/login" : "/register"}>{register ? "Sign in" : "Create an account"}</a></p>
      </div>
    </section>
  </main>;
}
