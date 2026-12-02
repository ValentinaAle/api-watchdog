"use client";
import { useState, type FormEvent } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

export function AuthForm({ register = false }: { register?: boolean }) {
  const router = useRouter(); const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [error, setError] = useState<string>(); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) { event.preventDefault(); setBusy(true); setError(undefined); try {
    if (register) { const response = await fetch("/api/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) }); if (!response.ok) throw new Error("register"); }
    const result = await signIn("credentials", { redirect: false, email, password }); if (result?.error) throw new Error("login"); router.replace("/"); router.refresh();
  } catch { setError(register ? "Registration could not be completed. Use a valid email and a 12-character password." : "Invalid email or password."); } finally { setBusy(false); } }
  return <main className="mx-auto max-w-md p-8"><h1 className="text-3xl font-semibold">{register ? "Create account" : "Sign in"}</h1><form onSubmit={submit} className="mt-6 space-y-4"><label className="block">Email<input aria-label="Email" className="mt-1 w-full rounded border p-3 text-slate-950" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label><label className="block">Password<input aria-label="Password" className="mt-1 w-full rounded border p-3 text-slate-950" type="password" minLength={12} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>{error ? <p role="alert">{error}</p> : null}<button className="rounded bg-cyan-300 px-4 py-3 font-bold text-slate-950" disabled={busy}>{busy ? "Please wait…" : register ? "Create account" : "Sign in"}</button></form><a className="mt-4 block underline" href={register ? "/login" : "/register"}>{register ? "Already have an account? Sign in" : "Need an account? Register"}</a></main>;
}
