"use client";

import { FormEvent, useEffect, useState } from "react";
import { X } from "lucide-react";
import { api } from "@/lib/client";

const prompts = ["Summarise business status today", "Which orders are delayed?", "Show low stock fabrics", "Which purchases are pending receipt?", "Show today's follow-ups"];

/** Quick-question panel for the Bandhani Assistant, opened from the top bar. */
export function CbosAssistant() {
  const [open, setOpen] = useState(false), [question, setQuestion] = useState(""), [answer, setAnswer] = useState(""), [error, setError] = useState(""), [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  async function ask(value: string) {
    if (value.trim().length < 3) return;
    setLoading(true); setError(""); setAnswer(""); setQuestion(value);
    try { setAnswer((await api<{ answer: string }>("/api/assistant/chat", { method: "POST", body: JSON.stringify({ question: value }) })).answer); }
    catch (caught) { setError((caught as Error).message); }
    finally { setLoading(false); }
  }
  function submit(event: FormEvent) { event.preventDefault(); ask(question); }

  return <>
    <button onClick={() => setOpen(true)} aria-haspopup="dialog" className="btn-ghost btn-sm hidden sm:inline-flex">Assistant</button>
    {open && <div className="fixed inset-0 z-[70] bg-ink/10" onMouseDown={(event) => event.currentTarget === event.target && setOpen(false)}>
      <section role="dialog" aria-modal="true" aria-labelledby="assistant-title" className="absolute right-4 top-16 flex h-[min(640px,calc(100vh-5rem))] w-[min(92vw,420px)] flex-col overflow-hidden rounded-lg border border-line bg-white shadow-pop animate-scale-in">
        <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <h2 id="assistant-title" className="text-[15px] font-semibold">Bandhani Assistant</h2>
            <p className="text-xs text-muted">Answers from your current orders, stock and leads.</p>
          </div>
          <button aria-label="Close assistant" onClick={() => setOpen(false)} className="rounded-md p-1.5 text-muted hover:bg-stone-100 hover:text-ink"><X size={16} /></button>
        </header>
        <div className="flex-1 overflow-y-auto p-4">
          {!answer && !loading && !error && <>
            <p className="text-xs font-medium text-muted">Try asking</p>
            <ul className="mt-2 space-y-1">{prompts.map((prompt) => <li key={prompt}><button disabled={loading} onClick={() => ask(prompt)} className="w-full rounded-md px-2.5 py-1.5 text-left text-sm text-ink/80 hover:bg-stone-100 hover:text-ink">{prompt}</button></li>)}</ul>
          </>}
          {loading && <div className="space-y-2">{["w-4/5", "w-full", "w-2/3"].map((width) => <div key={width} className={`skeleton h-3.5 ${width}`} />)}</div>}
          {answer && <div className="whitespace-pre-wrap text-sm leading-relaxed">{answer}</div>}
          {error && <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        </div>
        <form onSubmit={submit} className="flex gap-2 border-t border-line p-3">
          <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about orders, stock or leads" aria-label="Question" />
          <button disabled={loading || question.trim().length < 3} className="btn-primary shrink-0">Ask</button>
        </form>
      </section>
    </div>}
  </>;
}
