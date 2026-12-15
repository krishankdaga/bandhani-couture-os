"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { api, shortDate } from "@/lib/client";

type Notice = { id: string; title: string; category: string; severity: "info" | "warning" | "critical"; date: string | null; href: string; read: boolean };
const dots = { info: "bg-slate-400", warning: "bg-amber-500", critical: "bg-red-600" };
const tabs = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "critical", label: "Critical" },
] as const;

export function NotificationCenter() {
  const [open, setOpen] = useState(false), [notices, setNotices] = useState<Notice[]>([]), [unread, setUnread] = useState(0), [loading, setLoading] = useState(true), [filter, setFilter] = useState<"all" | "unread" | "critical">("all"), [updatedAt, setUpdatedAt] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  async function load() {
    setLoading(true);
    try {
      const result = await api<{ notifications: Notice[]; unreadCount: number; generatedAt: string }>("/api/notifications");
      setNotices(result.notifications); setUnread(result.unreadCount); setUpdatedAt(result.generatedAt);
    } catch { setNotices([]); setUnread(0); } finally { setLoading(false); }
  }
  useEffect(() => { load(); const timer = setInterval(load, 60000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    const close = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  async function markRead(key: string) {
    await api("/api/notifications/read", { method: "POST", body: JSON.stringify({ notificationKey: key }) });
    setNotices((current) => current.map((item) => item.id === key ? { ...item, read: true } : item));
    setUnread((value) => Math.max(0, value - 1));
  }
  async function markAll() {
    const keys = notices.filter((item) => !item.read).map((item) => item.id);
    if (!keys.length) return;
    await api("/api/notifications/read-all", { method: "POST", body: JSON.stringify({ notificationKeys: keys }) });
    setNotices((current) => current.map((item) => ({ ...item, read: true })));
    setUnread(0);
  }

  const visible = notices.filter((item) => filter === "all" || (filter === "unread" && !item.read) || (filter === "critical" && item.severity === "critical"));
  const synced = updatedAt ? `synced at ${new Date(updatedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}` : "syncing";

  return <div ref={ref} className="relative">
    <button aria-label="Notifications" aria-expanded={open} onClick={() => setOpen(!open)} className="relative grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-stone-100 hover:text-ink">
      <Bell size={18} />
      {unread > 0 && <span className="absolute right-0.5 top-0.5 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-[10px] font-semibold leading-[18px] text-white">{Math.min(unread, 99)}</span>}
    </button>
    {open && <div className="absolute right-0 z-50 mt-2 w-[min(92vw,420px)] overflow-hidden rounded-lg border border-line bg-white shadow-pop animate-scale-in">
      <div className="flex items-start justify-between gap-3 px-4 pt-3">
        <div>
          <h2 className="text-[15px] font-semibold">Notifications</h2>
          <p className="text-xs text-muted">{unread} unread, {synced}</p>
        </div>
        <div className="flex gap-1">
          <button onClick={markAll} disabled={!unread} className="btn-ghost btn-sm">Mark all read</button>
          <button onClick={load} disabled={loading} className="btn-ghost btn-sm">{loading ? "Refreshing..." : "Refresh"}</button>
        </div>
      </div>
      <div className="mt-2 flex gap-1 border-b border-line px-2">
        {tabs.map((tab) => <button key={tab.id} onClick={() => setFilter(tab.id)} aria-pressed={filter === tab.id} className={`-mb-px border-b-2 px-2.5 py-2 text-[13px] ${filter === tab.id ? "border-wine font-medium text-ink" : "border-transparent text-muted hover:text-ink"}`}>{tab.label}</button>)}
      </div>
      <div className="max-h-[62vh] divide-y divide-stone-100 overflow-y-auto">
        {loading && !notices.length
          ? <div className="space-y-2 p-4">{[1, 2, 3].map((item) => <div key={item} className="skeleton h-12" />)}</div>
          : visible.length
            ? visible.map((notice) => <div key={notice.id} className={`flex gap-3 px-4 py-3 ${notice.read ? "opacity-60" : ""}`}>
                <span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${dots[notice.severity]}`} aria-label={notice.severity} />
                <Link href={notice.href} onClick={() => { markRead(notice.id); setOpen(false); }} className="min-w-0 flex-1">
                  <p className="text-sm font-medium leading-snug">{notice.title}</p>
                  <p className="mt-0.5 text-xs text-muted">{notice.category}{notice.date ? `, ${shortDate(notice.date)}` : ""}</p>
                </Link>
                {!notice.read && <button onClick={() => markRead(notice.id)} className="self-start rounded px-1.5 py-0.5 text-xs text-wine hover:bg-tint">Mark read</button>}
              </div>)
            : <p className="px-4 py-10 text-center text-sm text-muted">{filter === "all" ? "Nothing needs your attention right now." : `No ${filter} notifications.`}</p>}
      </div>
    </div>}
  </div>;
}
