"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { api } from "@/lib/client";

type Message = { role: "user" | "assistant"; content: string };

// Entity references the assistant mentions become deep links to the matching
// record list (mirrors the hrefs the global search uses).
const ENTITY_RE = /(\bBD-\d{3,}\b|\bPO-\d{4}-\d{3,}\b)/g;
function entityHref(token: string): string | null {
  if (/^BD-\d+$/.test(token)) return `/orders?search=${encodeURIComponent(token)}`;
  if (/^PO-\d{4}-\d+$/.test(token)) return `/purchases?search=${encodeURIComponent(token)}`;
  return null;
}
function linkifyEntities(text: string, keyPrefix: string) {
  return text.split(ENTITY_RE).map((part, i) => {
    const href = entityHref(part);
    if (href) return <Link key={`${keyPrefix}-e${i}`} href={href} className="link font-medium">{part}</Link>;
    return <span key={`${keyPrefix}-t${i}`}>{part}</span>;
  });
}

const PROMPT_GROUPS: Array<{ label: string; prompts: string[] }> = [
  { label: "Business", prompts: ["Summarise business status today", "What requires attention?", "What happened this week?"] },
  { label: "Orders & production", prompts: ["Which orders are delayed?", "Which orders are due this week?", "Show production bottlenecks"] },
  { label: "Inventory & purchases", prompts: ["Show low stock fabrics", "What inventory is reserved?", "Which purchases are pending receipt?"] },
  { label: "People & stores", prompts: ["Show employee performance", "Compare store performance", "Who are our top customers?"] },
];
const RECENTS_KEY = "bandhani:assistant:recents";

/** Render inline markdown emphasis (**bold**), entity links, and strip stray asterisks. */
function renderInline(text: string, keyPrefix: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).flatMap((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return [<strong key={`${keyPrefix}-b${i}`}>{linkifyEntities(part.slice(2, -2), `${keyPrefix}-b${i}`)}</strong>];
    return linkifyEntities(part.replace(/\*\*?/g, ""), `${keyPrefix}-${i}`);
  });
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard unavailable */ }
      }}
      className="mt-3 text-xs text-muted hover:text-wine"
          >
      {copied ? "Copied" : "Copy answer"}
    </button>
  );
}

/** Turn the assistant's lightweight markdown into clean, professional formatting. */
function FormattedMessage({ content }: { content: string }) {
  const lines = content.split("\n");
  const blocks: React.ReactNode[] = [];
  let bullets: string[] = [];
  const flush = (key: string) => {
    if (!bullets.length) return;
    blocks.push(
      <ul key={key} className="my-1.5 list-disc space-y-1 pl-5 marker:text-stone-400">
        {bullets.map((b, i) => (
          <li key={i}>{renderInline(b, `${key}-${i}`)}</li>
        ))}
      </ul>
    );
    bullets = [];
  };
  lines.forEach((raw, idx) => {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (bullet) { bullets.push(bullet[1]); return; }
    flush(`ul-${idx}`);
    if (!line.trim()) return;
    if (heading) { blocks.push(<p key={idx} className="mt-2 font-semibold">{renderInline(heading[1], `h-${idx}`)}</p>); return; }
    blocks.push(<p key={idx} className="leading-relaxed">{renderInline(line, `p-${idx}`)}</p>);
  });
  flush("ul-end");
  return <div className="space-y-1.5">{blocks}</div>;
}

export default function AssistantPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [recents, setRecents] = useState<string[]>([]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  // Progressive (typewriter) reveal of the latest answer. The API returns a
  // single JSON answer; we stream it client-side so it feels live without
  // changing the request/response contract.
  const [streaming, setStreaming] = useState<string | null>(null);
  const streamTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [error, setError] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const busy = loading || streaming !== null;

  useEffect(() => {
    try { setRecents(JSON.parse(localStorage.getItem(RECENTS_KEY) || "[]")); } catch { /* ignore */ }
  }, []);
  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }); }, [messages, loading, streaming]);
  useEffect(() => () => { if (streamTimer.current) clearInterval(streamTimer.current); }, []);

  function revealAnswer(full: string) {
    if (streamTimer.current) clearInterval(streamTimer.current);
    if (!full) { setMessages((items) => [...items, { role: "assistant", content: "No answer was returned." }]); return; }
    const step = Math.max(2, Math.ceil(full.length / 80));
    let i = 0;
    setStreaming("");
    streamTimer.current = setInterval(() => {
      i += step;
      if (i >= full.length) {
        if (streamTimer.current) clearInterval(streamTimer.current);
        streamTimer.current = null;
        setStreaming(null);
        setMessages((items) => [...items, { role: "assistant", content: full }]);
      } else {
        setStreaming(full.slice(0, i));
      }
    }, 18);
  }

  function rememberQuestion(value: string) {
    setRecents((prev) => {
      const next = [value, ...prev.filter((item) => item !== value)].slice(0, 8);
      try { localStorage.setItem(RECENTS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }
  function clearRecents() {
    setRecents([]);
    try { localStorage.removeItem(RECENTS_KEY); } catch { /* ignore */ }
  }

  async function ask(value: string) {
    const trimmed = value.trim();
    if (trimmed.length < 3 || busy) return;
    rememberQuestion(trimmed);
    setMessages((items) => [...items, { role: "user", content: trimmed }]);
    setQuestion(""); setLoading(true); setError("");
    try {
      const result = await api<{ answer: string }>("/api/assistant/chat", { method: "POST", body: JSON.stringify({ question: trimmed }) });
      setLoading(false);
      revealAnswer(result.answer);
    } catch (caught) { setError((caught as Error).message); setLoading(false); }
  }
  function submit(event: FormEvent) { event.preventDefault(); ask(question); }

  return (
    <>
      <PageHeader title="Bandhani Assistant" description="Ask questions about orders, production, stock, customers and staff. Answers come from live records you have access to." />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
        <section className="card flex min-h-[620px] flex-col overflow-hidden">
          <div ref={scrollRef} className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
            {!messages.length && !loading && streaming === null && (
              <div className="max-w-lg py-10">
                <h2 className="text-lg font-semibold">What would you like to know?</h2>
                <p className="mt-1 text-sm text-muted">The assistant only sees records you are allowed to see, and says so when something is not recorded.</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {["Summarise business status today", "Which orders are delayed?", "Compare store performance"].map((prompt) => (
                    <button key={prompt} onClick={() => ask(prompt)} className="btn-secondary btn-sm">{prompt}</button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((message, index) => message.role === "user" ? (
              <div key={index} className="flex justify-end">
                <div className="max-w-[75%] rounded-lg bg-tint px-4 py-2.5 text-sm leading-relaxed text-ink">{message.content}</div>
              </div>
            ) : (
              <div key={index} className="max-w-3xl text-sm leading-relaxed text-ink/90">
                <FormattedMessage content={message.content} />
                <CopyButton text={message.content} />
              </div>
            ))}
            {streaming !== null && (
              <div className="max-w-3xl text-sm leading-relaxed text-ink/90">
                <FormattedMessage content={streaming} />
                <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-wine/60 align-middle" aria-hidden />
              </div>
            )}
            {loading && (
              <div className="max-w-md space-y-2" aria-live="polite">
                <p className="text-xs text-muted">Reading live records…</p>
                {["w-40", "w-56", "w-32"].map((width) => <div key={width} className={`skeleton h-2.5 ${width}`} />)}
              </div>
            )}
            {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
          </div>
          <form onSubmit={submit} className="flex gap-2 border-t border-line p-4">
            <input aria-label="Your question" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about orders, production, stock, purchases, customers, leads, staff or stores…" />
            <button disabled={busy || question.trim().length < 3} className="btn-primary">Send</button>
          </form>
        </section>

        <aside className="space-y-6">
          <div className="card p-5">
            <h2 className="section-title">Suggested questions</h2>
            <div className="mt-3 space-y-4">
              {PROMPT_GROUPS.map((group) => (
                <div key={group.label}>
                  <p className="mb-1 text-xs text-muted">{group.label}</p>
                  <ul>
                    {group.prompts.map((prompt) => (
                      <li key={prompt}><button onClick={() => ask(prompt)} disabled={busy} className="-mx-2 block w-[calc(100%+1rem)] rounded-md px-2 py-1.5 text-left text-sm text-ink/80 hover:bg-stone-100 hover:text-ink disabled:opacity-50">{prompt}</button></li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          {recents.length > 0 && (
            <div className="card p-5">
              <div className="flex items-baseline justify-between">
                <h2 className="section-title">Recent questions</h2>
                <button onClick={clearRecents} className="text-xs text-muted hover:text-wine">Clear</button>
              </div>
              <ul className="mt-2">
                {recents.map((item) => (
                  <li key={item}><button onClick={() => ask(item)} disabled={busy} className="-mx-2 block w-[calc(100%+1rem)] truncate rounded-md px-2 py-1.5 text-left text-sm text-ink/80 hover:bg-stone-100 hover:text-ink disabled:opacity-50" title={item}>{item}</button></li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
