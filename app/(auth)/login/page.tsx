"use client";

import { FormEvent, useState } from "react";
import { KeyRound, ShieldCheck, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { safeResponseJson } from "@/lib/json";

// This page deliberately keeps the original brand look (charcoal, gold, serif
// headline). Its colours are written out here instead of using the app tokens.
const label = "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500";
const field = "h-auto w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-[#222222] shadow-sm outline-none transition placeholder:text-stone-400 hover:border-stone-300 focus:border-[#1499b3] focus:ring-2 focus:ring-[#56cfe1]/30";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLoading(true); setError("");
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
    const result = await safeResponseJson<{ error?: string }>(response, {});
    if (!response.ok) { setError(result.error || `Sign in failed (${response.status})`); setLoading(false); return; }
    router.push("/"); router.refresh();
  }

  return <main className="grid min-h-screen bg-[#f6f6f5] text-[#222222] lg:grid-cols-[1.1fr_.9fr]">
    <section className="relative hidden overflow-hidden bg-gradient-to-br from-[#222222] via-[#222222] to-[#0f0f0f] p-12 text-white lg:flex lg:flex-col lg:justify-between">
      <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full border border-[#c0973f]/30"/><div className="absolute -bottom-36 -left-20 h-96 w-96 rounded-full border border-white/10"/><div className="absolute right-10 bottom-1/3 h-64 w-64 rounded-full bg-[#c0973f]/10 blur-3xl"/>
      {/* Brand emblem watermark (inverted to white for the dark panel) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/bandhani-emblem.png" alt="" aria-hidden className="pointer-events-none absolute -right-12 bottom-0 h-[460px] w-[460px] object-contain opacity-[0.07] [filter:invert(1)]" />
      <div className="relative flex items-center gap-4"><span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-white p-1.5 shadow-lg ring-1 ring-[#c0973f]/30">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/bandhani-emblem.png" alt="Bandhani emblem" className="h-full w-full object-contain" /></span><div><p className="font-login-display text-lg font-semibold tracking-[-0.005em]">Bandhani · Siddhartha Daga</p><p className="text-xs font-bold uppercase tracking-[.28em] text-[#c0973f]">Couture OS</p></div></div>
      <div className="relative max-w-xl"><p className="text-xs font-bold uppercase tracking-[.28em] text-[#c0973f]">Designed for considered couture</p><h1 className="font-login-display mt-5 text-5xl font-semibold leading-[1.08] tracking-[-0.005em] [text-wrap:wrap]">Every client, order, and atelier detail in one place.</h1><p className="mt-6 max-w-lg text-base leading-relaxed text-white/70">A private operating workspace for the Bandhani / Siddhartha Daga team.</p></div>
      <div className="relative flex gap-6 text-xs text-white/60"><span className="flex items-center gap-2"><ShieldCheck size={15}/>Role-based access</span><span className="flex items-center gap-2"><Sparkles size={15}/>Couture workflows</span></div>
    </section>
    <section className="grid place-items-center p-6 sm:p-10"><div className="w-full max-w-md rounded-2xl border border-stone-200/70 bg-white p-8 shadow-[0_2px_4px_rgba(38,35,31,.06),0_18px_44px_rgba(38,35,31,.09)] animate-scale-in sm:p-10">
      <div className="mb-8">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/logo-wordmark.png" alt="Bandhani — Siddhartha Daga" className="mb-7 h-9 w-auto object-contain lg:hidden" /><p className="text-xs font-bold uppercase tracking-[.3em] text-[#c0973f]">Private team access</p><h2 className="font-login-display mt-2 text-3xl font-semibold tracking-[-0.005em]">Welcome back</h2><p className="mt-2 text-sm text-stone-500">Sign in to continue to Couture OS.</p></div>
      <form onSubmit={submit} className="space-y-4">
        <div><label htmlFor="login-email" className={label}>Email</label><input id="login-email" className={field} name="email" type="email" autoComplete="email" placeholder="you@company.com" required /></div>
        <div><label htmlFor="login-password" className={label}>Password</label><input id="login-password" className={field} name="password" type="password" autoComplete="current-password" required /></div>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <button disabled={loading} className="inline-flex w-full items-center justify-center rounded-lg bg-[#222222] px-4 py-2 text-sm font-semibold leading-none text-white shadow-sm transition hover:bg-[#222222]/90 hover:shadow-md focus-visible:ring-[#1499b3]">{loading ? "Signing in..." : "Sign in"}</button>
      </form>
      <div className="mt-6 flex items-start gap-3 rounded-xl bg-stone-50 p-4"><KeyRound size={17} className="mt-0.5 shrink-0 text-[#c0973f]"/><p className="text-xs leading-relaxed text-stone-500"><strong className="text-stone-700">Forgot your password?</strong><br/>Contact the Bandhani / Siddhartha Daga owner or system administrator to reset access.</p></div>
    </div></section>
  </main>;
}
