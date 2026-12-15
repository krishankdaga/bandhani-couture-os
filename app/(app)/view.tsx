"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ErrorState, LoadingState } from "@/components/async-state";
import { StatusBadge } from "@/components/status-badge";
import { StatCard, StatStrip } from "@/components/ui";
import { api, shortDate } from "@/lib/client";
import { humanize } from "@/lib/text";
type Dashboard = { generatedAt: string; companyStatus: string; companyRoleName: string | null; permissions: string[]; metrics: { activeLeadsToday: number; followUpsDueToday: number; activeOrders: number; ordersAtRisk: number; delayedOrders: number; deliveriesDueThisWeek: number; materialShortages: number }; highValueOrders: Array<{ id: string; orderNumber: string; delayState: string; customer: { name: string }; deliveryDate: string }>; bottlenecks: Array<{ type: string; label: string; count: number; red: number; yellow: number }>; recentAudit: Array<{ id: string; action: string; entity: string; createdAt: string; user: { name: string } | null }>; followUps: Array<{ id: string; name: string; phone: string; status: string; followUpDate: string }>; lowStock: Array<{ id: string; sku: string; name: string; quantity: string; reorderAt: string; unit: string }>; shortages: Array<{ id: string; sku: string; name: string; unit: string; shortage: number; recommendedQty: number }>; pendingPurchases: Array<{ id: string; purchaseNo: string; vendorName: string; status: string; expectedDate: string | null }> };

export default function DashboardPage() {
  const [data, setData] = useState<Dashboard | null>(null), [error, setError] = useState(""), [loading, setLoading] = useState(true), [refreshing, setRefreshing] = useState(false);
  async function load(refresh = false) { refresh ? setRefreshing(true) : setLoading(true); setError(""); try { setData(await api<Dashboard>("/api/dashboard")); } catch (caught) { setError((caught as Error).message); } finally { setLoading(false); setRefreshing(false); } }
  useEffect(() => { load(); }, []);
  if (loading) return <><h1 className="mb-6 text-[26px] font-semibold leading-tight">Today</h1><LoadingState label="Loading today's work..." /></>;
  if (error && !data) return <ErrorState message={error} retry={() => load()} />;
  if (!data) return null;

  const can = (permission: string) => data.permissions.includes(permission);
  const actions = [
    ["leads.create", "New lead", "/leads"],
    ["customers.create", "Add customer", "/customers"],
    ["orders.create", "New order", "/orders"],
    ["inventory.create", "Add stock item", "/inventory"],
    ["purchases.create", "New purchase", "/purchases"],
  ] as const;
  const attention = [
    ...(data.shortages ?? []).slice(0, 2).map((item) => ({ id: `sh-${item.id}`, title: `Material shortage: ${item.name}`, detail: `Short by ${item.shortage} ${item.unit}. Buy about ${item.recommendedQty} ${item.unit}.`, href: "/inventory", severity: "critical" })),
    ...data.followUps.slice(0, 2).map((item) => ({ id: `f-${item.id}`, title: `Follow up with ${item.name}`, detail: item.phone, href: "/leads", severity: "warning" })),
    ...data.lowStock.slice(0, 2).map((item) => ({ id: `s-${item.id}`, title: `Low stock: ${item.name} (${item.sku})`, detail: `${item.quantity} ${item.unit} left`, href: "/inventory", severity: "critical" })),
    ...data.pendingPurchases.slice(0, 2).map((item) => ({ id: `p-${item.id}`, title: `Receive ${item.purchaseNo}`, detail: item.vendorName, href: "/purchases", severity: "warning" })),
    ...data.highValueOrders.filter((item) => item.delayState !== "GREEN").slice(0, 2).map((item) => ({ id: `o-${item.id}`, title: `${item.orderNumber} is ${item.delayState === "RED" ? "delayed" : "at risk"}`, detail: item.customer.name, href: `/orders/${item.id}`, severity: item.delayState === "RED" ? "critical" : "warning" })),
  ].slice(0, 7);

  const m = data.metrics;
  const summary = m.delayedOrders > 0
    ? `${m.delayedOrders} of ${m.activeOrders} active ${m.activeOrders === 1 ? "order is" : "orders are"} past the promised delivery date.`
    : m.ordersAtRisk > 0
    ? `Nothing is delayed. ${m.ordersAtRisk} ${m.ordersAtRisk === 1 ? "order is" : "orders are"} at risk this week.`
    : "Every active order is on track.";
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  const updated = new Date(data.generatedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

  return (
    <div>
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm text-muted">{today}</p>
          <h1 className="mt-0.5 text-[26px] font-semibold leading-tight">Today</h1>
          <p className="mt-1 text-sm text-muted">{summary}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted">Updated {updated}</span>
          <button onClick={() => load(true)} disabled={refreshing} className="btn-secondary btn-sm">{refreshing ? "Refreshing..." : "Refresh"}</button>
        </div>
      </div>

      <StatStrip className="grid-cols-2 sm:grid-cols-5">
        <StatCard className="col-span-2 sm:col-span-1" label="Delayed" value={m.delayedOrders} tone={m.delayedOrders > 0 ? "danger" : "default"} href={can("orders.view") ? "/orders?delay=RED" : undefined} />
        <StatCard label="At risk" value={m.ordersAtRisk} tone={m.ordersAtRisk > 0 ? "warning" : "default"} href={can("orders.view") ? "/orders?delay=YELLOW" : undefined} />
        <StatCard label="Active orders" value={m.activeOrders} href={can("orders.view") ? "/orders" : undefined} />
        <StatCard label="Deliveries this week" value={m.deliveriesDueThisWeek} href={can("orders.view") ? "/orders?view=DUE_WEEK" : undefined} />
        <StatCard label="Follow-ups today" value={m.followUpsDueToday} href={can("leads.view") ? "/leads" : undefined} />
      </StatStrip>

      {error && <div className="mb-4"><ErrorState message={error} retry={() => load(true)} /></div>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="card overflow-hidden">
          <header className="border-b border-line px-5 py-3.5"><h2 className="section-title">Needs attention</h2><p className="text-sm text-muted">Work that could affect a customer, a delivery or stock.</p></header>
          {attention.length
            ? <ul className="divide-y divide-stone-100">{attention.map((item) => <li key={item.id}><Link href={item.href} className="flex items-start gap-3 px-5 py-3 hover:bg-stone-50"><span aria-label={item.severity === "critical" ? "Urgent" : "Soon"} className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${item.severity === "critical" ? "bg-red-600" : "bg-amber-500"}`} /><span className="min-w-0"><span className="block text-sm font-medium">{item.title}</span><span className="block text-xs text-muted">{item.detail}</span></span></Link></li>)}</ul>
            : <p className="px-5 py-10 text-sm text-muted">Nothing urgent right now. Shortages, follow-ups and orders at risk will appear here.</p>}
        </section>

        {actions.some(([permission]) => can(permission)) && <section className="card self-start">
          <header className="border-b border-line px-5 py-3.5"><h2 className="section-title">Quick links</h2></header>
          <ul className="p-2">{actions.filter(([permission]) => can(permission)).map(([permission, label, href]) => <li key={permission}><Link href={href} className="block rounded-md px-3 py-2 text-sm text-ink/80 hover:bg-stone-100 hover:text-ink">{label}</Link></li>)}</ul>
        </section>}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className="card overflow-hidden">
          <header className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-3.5"><h2 className="section-title">Recent activity</h2>{can("audit.view") && <Link href="/audit-logs" className="text-sm text-wine hover:underline">View all</Link>}</header>
          {data.recentAudit.length
            ? <ul className="divide-y divide-stone-100">{data.recentAudit.slice(0, 5).map((item) => <li key={item.id} className="flex items-baseline justify-between gap-3 px-5 py-3"><span className="min-w-0"><span className="block text-sm font-medium">{humanize(item.action)}</span><span className="block text-xs text-muted">{item.entity}, by {item.user?.name ?? "System"}</span></span><span className="shrink-0 text-xs tabular-nums text-muted">{shortDate(item.createdAt)}</span></li>)}</ul>
            : <p className="px-5 py-10 text-sm text-muted">No recent activity yet.</p>}
        </section>
        <section className="card overflow-hidden">
          <header className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-3.5"><h2 className="section-title">Production</h2>{can("production.view") && <Link href="/production" className="text-sm text-wine hover:underline">View all</Link>}</header>
          {data.bottlenecks.length
            ? <ul className="divide-y divide-stone-100">{data.bottlenecks.slice(0, 4).map((item) => <li key={item.type} className="flex items-center justify-between gap-3 px-5 py-3"><span><span className="block text-sm font-medium">{item.label}</span><span className="block text-xs text-muted">{item.red} delayed, {item.yellow} at risk</span></span><StatusBadge value={item.red ? "RED" : "YELLOW"} /></li>)}</ul>
            : <p className="px-5 py-10 text-sm text-muted">Every production stage is on track.</p>}
        </section>
      </div>
    </div>
  );
}
