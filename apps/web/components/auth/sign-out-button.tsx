"use client";
import { signOut } from "next-auth/react";
export function SignOutButton() { return <button className="text-sm text-slate-300 underline" onClick={() => void signOut({ callbackUrl: "/login" })}>Sign out</button>; }
