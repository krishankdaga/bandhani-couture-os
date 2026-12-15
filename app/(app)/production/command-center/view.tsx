"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ErrorState, LoadingState } from "@/components/async-state";
import { PageHeader } from "@/components/page-header";
import { StatCard, StatStrip } from "@/components/ui";
import { humanize } from "@/lib/text";
import { StatusBadge } from "@/components/status-badge";
import { api, money, shortDate } from "@/lib/client";

type OrderRow = {
  id: string; orderNumber: string; customer: { id: string; name: string } | null; stylist: { name: string } | null;
  priority: string; orderValue: string; deliveryDate: string; status: string; delayState: string;
  completedStages: number; totalStages: number; blocked: boolean;
  currentStage: { label: string; owner: string | null; delayState: string } | null;
  materials: { lines: number; requiredQty: number; consumedQty: number };
};
type Bottleneck = { type: string; label: string; count: number; red: number; yellow: number };
type Capacity = { name: string; open: number; red: number };
type Shortage = { id: string; sku: string; name: string; unit: string; shortage: number; recommendedQty: number };
type Data = {
  generatedAt: string;
  metrics: { activeOrders: number; delayed: number; atRisk: number; blocked: number; dueThisWeek: number; shortages: number };
  highRisk: OrderRow[]; dueThisWeek: OrderRow[]; bottlenecks: Bottleneck[]; capacity: Capacity[]; shortages: Shortage[]; canViewInventory: boolean;
};

function OrderList({ rows, empty }: { rows: OrderRow[]; empty: string }) {
  if (!rows.length) return <p className="px-5 py-8 text-sm text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-stone-100">
      {rows.map((o) => (
        <li key={o.id}>
          <Link href={`/orders/${o.id}`} className="flex items-start justify-between gap-4 px-5 py-3 hover:bg-stone-50">
            <span className="min-w-0">
              <span className="block text-sm"><span className="font-medium">{o.orderNumber}</span><span className="text-muted"> for {o.customer?.name ?? "unknown customer"}</span></span>
              <span className="block text-xs text-muted">
                {o.currentStage ? `${o.currentStage.label}${o.currentStage.owner ? ` with ${o.currentStage.owner}` : ""}. ` : "All stages complete. "}
                {o.completedStages} of {o.totalStages} stages done.
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <StatusBadge value={o.delayState} />
              <span className="text-xs tabular-nums text-muted">Due {shortDate(o.deliveryDate)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Panel({ title, description, action, children, className = "" }: { title: string; description?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card overflow-hidden ${className}`}>
      <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-3.5">
        <div><h2 className="section-title">{title}</h2>{description && <p className="text-sm text-muted">{description}</p>}</div>
        {action}
      </header>
      {children}
    </section>
  );
}

export default function CommandCenterPage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setData(await api<Data>("/api/production/command-center")); }
    catch (caught) { setError((caught as Error).message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const header = <PageHeader title="Command center" description="Delays, bottlenecks, team load and material shortages across production." />;
  if (loading) return <>{header}<LoadingState label="Loading command center..." rows={4} /></>;
  if (error || !data) return <>{header}<ErrorState message={error || "The command center could not be loaded."} retry={load} /></>;

  const m = data.metrics;
  return (
    <>
      {header}

      <StatStrip className="grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Active orders" value={m.activeOrders} hint="Confirmed, in production or ready" href="/orders" />
        <StatCard label="Delayed" value={m.delayed} tone={m.delayed > 0 ? "danger" : "default"} hint="Past the delivery date" href="/orders?delay=RED" />
        <StatCard label="At risk" value={m.atRisk} tone={m.atRisk > 0 ? "warning" : "default"} hint="Due soon or recovering" href="/orders?delay=YELLOW" />
        <StatCard label="Blocked stages" value={m.blocked} tone={m.blocked > 0 ? "warning" : "default"} hint="Marked blocked" href="/production" />
        <StatCard label="Due this week" value={m.dueThisWeek} hint="Delivery within 7 days" href="/orders?view=DUE_WEEK" />
        <StatCard label="Material shortages" value={m.shortages} tone={m.shortages > 0 ? "danger" : "default"} hint="Short of reserved stock" href={data.canViewInventory ? "/inventory" : undefined} />
      </StatStrip>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Orders at risk" description="Delayed, at risk or blocked. Start with these.">
          <OrderList rows={data.highRisk} empty="No orders are at risk. Production is on track." />
        </Panel>

        <Panel title="Delivering this week" description="Orders promised for the next 7 days.">
          <OrderList rows={data.dueThisWeek} empty="No deliveries are due this week." />
        </Panel>

        <Panel title="Stage bottlenecks" description="Where delayed work is piling up.">
          {data.bottlenecks.length ? (
            <ul className="divide-y divide-stone-100">
              {data.bottlenecks.map((b) => (
                <li key={b.type} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span className="text-sm font-medium">{b.label}</span>
                  <span className="flex items-center gap-2 text-xs">
                    {b.red > 0 && <span className="badge bg-red-50 text-red-700">{b.red} delayed</span>}
                    {b.yellow > 0 && <span className="badge bg-amber-50 text-amber-800">{b.yellow} at risk</span>}
                    <span className="tabular-nums text-muted">{b.count} open</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="px-5 py-8 text-sm text-muted">No bottlenecks. Every open stage is on track.</p>}
        </Panel>

        <Panel title="Team load" description="Open stages assigned to each person.">
          {data.capacity.length ? (
            <ul className="divide-y divide-stone-100">
              {data.capacity.map((c) => (
                <li key={c.name} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span className="text-sm font-medium">{c.name}</span>
                  <span className="flex items-center gap-3">
                    {c.red > 0 && <span className="badge bg-red-50 text-red-700">{c.red} delayed</span>}
                    <span className="text-sm tabular-nums">{c.open} {c.open === 1 ? "stage" : "stages"}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="px-5 py-8 text-sm text-muted">No stages are assigned to team members yet.</p>}
        </Panel>
      </div>

      {data.canViewInventory && (
        <Panel className="mt-6" title="Material shortages" description="Reserved for orders but not in stock." action={<Link href="/inventory" className="btn-secondary btn-sm">Open inventory</Link>}>
          {data.shortages.length ? (
            <ul className="divide-y divide-stone-100">
              {data.shortages.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span><span className="block text-sm font-medium">{item.name} <span className="font-normal text-muted">{item.sku}</span></span><span className="block text-xs text-amber-800">Short by {item.shortage} {item.unit}</span></span>
                  <span className="text-xs text-muted">Buy about {item.recommendedQty} {item.unit}</span>
                </li>
              ))}
            </ul>
          ) : <p className="px-5 py-8 text-sm text-muted">No shortages. Stock covers every reservation.</p>}
        </Panel>
      )}
    </>
  );
}
