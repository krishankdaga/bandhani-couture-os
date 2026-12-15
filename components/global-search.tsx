"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { api } from "@/lib/client";
type Result = { id: string; title: string; subtitle: string; href: string };

// Shown when the field is empty — explains the search's reach without looking sparse.
const SEARCHABLE = [
  { label: "Customers", hint: "name, phone or email" },
  { label: "Leads", hint: "name or phone" },
  { label: "Orders", hint: "order number" },
  { label: "Inventory", hint: "SKU or item name" },
  { label: "Purchases", hint: "PO number or vendor" },
];
export function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false), [query, setQuery] = useState(""), [groups, setGroups] = useState<Record<string, Result[]>>({}), [loading, setLoading] = useState(false), [error, setError] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [mounted, setMounted] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => setMounted(true), []);
  // Flat, ordered list across groups so arrow keys move through every result.
  const flat = Object.entries(groups).flatMap(([label, items]) => items.map((item) => ({ ...item, label })));

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setOpen(true); }
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 50); else { setQuery(""); setGroups({}); setError(""); } }, [open]);
  useEffect(() => {
    if (query.trim().length < 2) { setGroups({}); setLoading(false); return; }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true); setError("");
      try { const result = await api<{ groups: Record<string, Result[]> }>(`/api/search?q=${encodeURIComponent(query)}`, { signal: controller.signal }); setGroups(result.groups); }
      catch (caught) { if ((caught as Error).name !== "AbortError") setError((caught as Error).message); }
      finally { setLoading(false); }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);

  // Keep the highlighted result in range as results change.
  useEffect(() => { setActiveIndex(0); }, [groups]);

  function onInputKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!flat.length) return;
    if (event.key === "ArrowDown") { event.preventDefault(); setActiveIndex((i) => (i + 1) % flat.length); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActiveIndex((i) => (i - 1 + flat.length) % flat.length); }
    else if (event.key === "Enter") {
      const target = flat[activeIndex];
      if (target) { event.preventDefault(); setOpen(false); router.push(target.href); }
    }
  }

  const total = Object.values(groups).reduce((sum, items) => sum + items.length, 0);

  return (
    <>
      <button onClick={() => setOpen(true)} className="hidden h-9 w-72 items-center gap-2 rounded-md border border-line bg-stone-50 px-3 text-sm text-muted transition-colors hover:border-stone-300 hover:bg-white md:flex">
        <Search size={15} className="text-stone-400" /><span className="flex-1 text-left">Search</span><kbd className="rounded border border-line bg-white px-1.5 py-0.5 font-sans text-[11px] text-muted">⌘K</kbd>
      </button>
      <button aria-label="Search" onClick={() => setOpen(true)} className="grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-stone-100 md:hidden"><Search size={18} /></button>

      {mounted && open && createPortal(
        <div className="fixed inset-0 z-[120] flex items-start justify-center bg-ink/30 px-4 pt-[12vh] animate-fade-in" onMouseDown={(event) => event.currentTarget === event.target && setOpen(false)}>
          <div className="w-full max-w-xl overflow-hidden rounded-lg border border-line bg-white shadow-pop animate-scale-in">
            {/* Search field */}
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Search size={17} className="shrink-0 text-stone-400" />
              <input ref={inputRef} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={onInputKey} role="combobox" aria-expanded={total > 0} aria-controls="global-search-results" aria-activedescendant={flat[activeIndex] ? `gs-${flat[activeIndex].label}-${flat[activeIndex].id}` : undefined} aria-label="Search" className="flex-1 border-0 bg-transparent px-0 py-3.5 text-[15px] text-ink placeholder:text-stone-400 hover:border-0 focus:outline-none focus:ring-0" placeholder="Search customers, leads, orders, inventory…" />
              <button aria-label="Close search" onClick={() => setOpen(false)} className="shrink-0 rounded-md p-1.5 text-stone-400 hover:bg-stone-100 hover:text-ink"><X size={16} /></button>
            </div>

            {/* Results */}
            <div id="global-search-results" role="listbox" className="max-h-[60vh] overflow-y-auto">
              {query.trim().length < 2 && (
                <div className="px-4 py-3">
                  <p className="text-xs text-muted">Type at least two characters. You can search:</p>
                  <dl className="mt-2 grid grid-cols-[7rem_1fr] gap-y-1.5 text-sm">
                    {SEARCHABLE.map((entity) => <div key={entity.label} className="contents"><dt className="font-medium text-ink">{entity.label}</dt><dd className="text-muted">by {entity.hint}</dd></div>)}
                  </dl>
                </div>
              )}
              {loading && <div className="space-y-2 p-3">{[1, 2, 3].map((item) => <div key={item} className="skeleton h-11" />)}</div>}
              {error && <p className="m-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
              {!loading && query.trim().length >= 2 && !error && total === 0 && (
                <div className="px-6 py-12 text-center">
                  <p className="text-sm font-medium text-ink">No results for “{query}”</p>
                  <p className="mt-1 text-xs text-muted">Check the spelling, or search by phone or order number. Only records you can access are shown.</p>
                </div>
              )}
              {!loading && Object.entries(groups).map(([label, items]) => items.length ? (
                <section key={label} className="px-2 pb-2 pt-1">
                  <h3 className="px-3 py-1.5 text-xs font-medium text-muted">{label}</h3>
                  {items.map((item) => {
                    const index = flat.findIndex((f) => f.label === label && f.id === item.id);
                    const active = index === activeIndex;
                    return (
                      <Link
                        key={`${label}-${item.id}`}
                        id={`gs-${label}-${item.id}`}
                        href={item.href}
                        role="option"
                        aria-selected={active}
                        ref={(el) => { if (active) el?.scrollIntoView({ block: "nearest" }); }}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => setOpen(false)}
                        className={`block rounded-md px-3 py-2 ${active ? "bg-tint" : "hover:bg-stone-50"}`}
                      >
                        <p className="truncate text-sm font-medium text-ink">{item.title}</p>
                        <p className="mt-0.5 truncate text-xs text-muted">{item.subtitle}</p>
                      </Link>
                    );
                  })}
                </section>
              ) : null)}
            </div>

            {/* Footer hint */}
            <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-xs text-muted">
              <span><kbd className="rounded border border-line bg-stone-50 px-1 font-sans">↑</kbd> <kbd className="rounded border border-line bg-stone-50 px-1 font-sans">↓</kbd> to move</span>
              <span><kbd className="rounded border border-line bg-stone-50 px-1 font-sans">Enter</kbd> to open</span>
              <span><kbd className="rounded border border-line bg-stone-50 px-1 font-sans">Esc</kbd> to close</span>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
