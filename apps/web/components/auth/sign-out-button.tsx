"use client";
import { signOut } from "next-auth/react";
export function SignOutButton() { return <button className="min-h-10 rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-cyan-300 hover:bg-cyan-300/10 hover:text-cyan-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300" onClick={() => void signOut({ callbackUrl: "/login" })}>Sign out</button>; }
