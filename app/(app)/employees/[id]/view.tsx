"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { AccessDenied } from "@/components/access-denied";
import { EmptyState, ErrorState, LoadingState } from "@/components/async-state";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { api, money, shortDate, toast } from "@/lib/client";
import { PERMISSION_GROUPS } from "@/lib/permissions";
import { humanize } from "@/lib/text";

type Profile = {
  id: string; name: string; email: string; image: string | null;
  companyStatus: string; role: string; companyRoleName: string | null;
  store: { id: string; name: string } | null; active: boolean; createdAt: string; permissions: string[];
  incentiveAmount: number | null;
};
type AuditEntry = { id: string; action: string; entity: string; entityId: string; createdAt: string };
type IncentiveStat = { count: number; amount: number };
type Metrics = {
  crm: { leadsHandled: number; leadsConverted: number; customersCreated: number | null };
  incentives: { pending: IncentiveStat; approved: IncentiveStat; paid: IncentiveStat };
  operations: { stockMovements: number; purchasesCreated: number | null; purchasesReceived: number | null };
  production: { stagesAssigned: number; stagesCompleted: number };
};
type ProfileResponse = { profile: Profile; recentAudit: AuditEntry[]; metrics: Metrics; canManageIncentive: boolean };

function Metric({ label, value }: { label: string; value: React.ReactNode | null }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-sm font-medium tabular-nums">{value === null ? <span className="font-normal text-muted">Not tracked</span> : value}</dd>
    </div>
  );
}

function MetricGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-sm font-medium">{title}</h3>
      <dl className="mt-1 divide-y divide-stone-100">{children}</dl>
    </div>
  );
}

export default function EmployeeProfilePage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [data, setData] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [incInput, setIncInput] = useState("");
  const [savingInc, setSavingInc] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setData(await api<ProfileResponse>(`/api/employees/${id}/profile`)); }
    catch (caught) { setError((caught as Error).message); }
    finally { setLoading(false); }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (data?.profile) setIncInput(data.profile.incentiveAmount != null ? String(data.profile.incentiveAmount) : ""); }, [data]);

  async function saveIncentive() {
    setSavingInc(true);
    try {
      const result = await api<{ incentiveAmount: number | null }>(`/api/employees/${id}/incentive`, { method: "PATCH", body: JSON.stringify({ incentiveAmount: incInput.trim() === "" ? null : Number(incInput) }) });
      toast(result.incentiveAmount != null ? "Incentive updated." : "Incentive cleared.");
      await load();
    } catch (caught) { toast((caught as Error).message, "error"); } finally { setSavingInc(false); }
  }

  const profile = data?.profile;
  const granted = new Set(profile?.permissions ?? []);
  // The profile API is the source of truth for access; a 403 surfaces here as a
  // permission/store-scope message, which we render as Access Denied rather than
  // a generic (retryable) error.
  const denied = /permission|within your store/i.test(error);

  return (
    <>
      <PageHeader title={profile?.name ?? "Employee profile"} description={profile?.email} action={<Link href="/employees" className="btn-secondary">All employees</Link>} />

      {loading ? <LoadingState label="Loading profile..." /> : denied ? <AccessDenied /> : error ? <ErrorState message={error} retry={() => load()} /> : profile && data && (
        <div className="space-y-6">
          <section className="card px-6 py-5">
            <dl className="grid grid-cols-2 gap-x-8 gap-y-4 md:grid-cols-5">
              <div><dt className="text-xs text-muted">Role</dt><dd className="mt-1 text-sm font-medium">{profile.companyRoleName ?? humanize(profile.role)}</dd></div>
              <div><dt className="text-xs text-muted">Store</dt><dd className="mt-1 text-sm font-medium">{profile.store?.name ?? "All stores"}</dd></div>
              <div><dt className="text-xs text-muted">Status</dt><dd className="mt-1"><StatusBadge value={profile.companyStatus} /></dd></div>
              <div><dt className="text-xs text-muted">Account</dt><dd className="mt-1"><StatusBadge value={profile.active ? "ACTIVE" : "INACTIVE"} /></dd></div>
              <div><dt className="text-xs text-muted">Joined</dt><dd className="mt-1 text-sm font-medium tabular-nums">{shortDate(profile.createdAt)}</dd></div>
            </dl>
          </section>

          <section className="card p-6">
            <h2 className="section-title">Performance</h2>
            <p className="text-sm text-muted">Work recorded against this person. Figures the system does not record yet show as not tracked.</p>
            <div className="mt-5 grid gap-x-10 gap-y-6 md:grid-cols-2 xl:grid-cols-4">
              <MetricGroup title="Leads and customers">
                <Metric label="Leads handled" value={data.metrics.crm.leadsHandled} />
                <Metric label="Leads converted" value={data.metrics.crm.leadsConverted} />
                <Metric label="Customers added" value={data.metrics.crm.customersCreated} />
              </MetricGroup>
              <MetricGroup title="Stock and purchases">
                <Metric label="Stock movements" value={data.metrics.operations.stockMovements} />
                <Metric label="Purchases created" value={data.metrics.operations.purchasesCreated} />
                <Metric label="Purchases received" value={data.metrics.operations.purchasesReceived} />
              </MetricGroup>
              <MetricGroup title="Production">
                <Metric label="Stages assigned" value={data.metrics.production.stagesAssigned} />
                <Metric label="Stages completed" value={data.metrics.production.stagesCompleted} />
              </MetricGroup>
              <MetricGroup title="Incentives">
                <Metric label={`Pending (${data.metrics.incentives.pending.count})`} value={money(data.metrics.incentives.pending.amount)} />
                <Metric label={`Approved (${data.metrics.incentives.approved.count})`} value={money(data.metrics.incentives.approved.amount)} />
                <Metric label={`Paid (${data.metrics.incentives.paid.count})`} value={money(data.metrics.incentives.paid.amount)} />
              </MetricGroup>
            </div>
          </section>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <section className="card p-6">
              <h2 className="section-title">Permissions summary</h2>
              <p className="text-sm text-muted">What this person can do, after their role and any individual changes.</p>
              <dl className="mt-4 divide-y divide-stone-100">
                {PERMISSION_GROUPS.map((group) => {
                  const allowed = group.permissions.filter((permission) => granted.has(permission));
                  return (
                    <div key={group.module} className="grid grid-cols-[9rem_1fr] gap-3 py-2.5">
                      <dt className="text-sm font-medium">{group.module}</dt>
                      <dd className="text-sm text-muted">{allowed.length ? allowed.map((permission) => humanize(permission.split(".")[1])).join(", ") : <span className="text-muted">No access</span>}</dd>
                    </div>
                  );
                })}
              </dl>
            </section>

            <div className="space-y-6">
              {data.canManageIncentive && (
                <section className="card p-6">
                  <h2 className="section-title">Incentive</h2>
                  <p className="text-sm text-muted">A fixed amount paid each time one of their orders is delivered on time. Leave blank for no incentive.</p>
                  <div className="mt-4 flex items-end gap-2">
                    <div className="flex-1"><label htmlFor="incentive-amount">Amount per on-time order (₹)</label><input id="incentive-amount" type="number" min="0" step="1" value={incInput} onChange={(e) => setIncInput(e.target.value)} placeholder="1000" /></div>
                    <button onClick={saveIncentive} disabled={savingInc} className="btn-primary">{savingInc ? "Saving..." : "Save"}</button>
                  </div>
                  <p className="mt-2 text-xs text-muted">{profile.incentiveAmount != null ? `Currently ${money(profile.incentiveAmount)} per on-time delivery.` : "No incentive set. This person is not eligible."}</p>
                </section>
              )}

              <section className="card p-6">
                <h2 className="section-title">Recent activity</h2>
                {data.recentAudit.length > 0 ? (
                  <ul className="mt-3 divide-y divide-stone-100">
                    {data.recentAudit.map((entry) => (
                      <li key={entry.id} className="flex items-baseline justify-between gap-3 py-2.5">
                        <span className="text-sm"><span className="font-medium">{humanize(entry.action)}</span> <span className="text-muted">{entry.entity}</span></span>
                        <span className="shrink-0 text-xs tabular-nums text-muted">{shortDate(entry.createdAt)}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-3 text-sm text-muted">Nothing recorded yet.</p>}
              </section>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
