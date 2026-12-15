"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ErrorState, LoadingState } from "@/components/async-state";
import { PageHeader } from "@/components/page-header";
import { api } from "@/lib/client";

type Check = { key: string; label: string; severity: "info" | "warning" | "critical"; count: number; href: string; sample: string[] };
type Data = { generatedAt: string; totalIssues: number; checks: Check[] };

const severityLabel: Record<Check["severity"], { text: string; className: string }> = {
  critical: { text: "Critical", className: "bg-red-50 text-red-700" },
  warning: { text: "Warning", className: "bg-amber-50 text-amber-800" },
  info: { text: "Info", className: "bg-stone-100 text-stone-600" },
};

export default function DataHealthPage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setData(await api<Data>("/api/data-health")); }
    catch (caught) { setError((caught as Error).message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const header = <PageHeader title="Data health" description="Records that are missing information or out of step, so you can fix them before they cause problems." />;
  if (loading) return <>{header}<LoadingState label="Running checks..." rows={4} /></>;
  if (error || !data) return <>{header}<ErrorState message={error || "The checks could not be run."} retry={load} /></>;

  const flagged = data.checks.filter((c) => c.count > 0);
  const clean = data.checks.filter((c) => c.count === 0);

  return (
    <>
      {header}

      <p className="mb-5 text-sm">
        <span className={`numeral mr-2 align-[-2px] text-[28px] ${data.totalIssues ? "text-amber-700" : "text-emerald-700"}`}>{data.totalIssues}</span>
        <span className="text-muted">{data.totalIssues === 1 ? "open issue" : "open issues"} across {data.checks.length} checks.</span>
      </p>

      {flagged.length > 0 && (
        <div className="table-wrap mb-6">
          <table>
            <thead><tr><th>Check</th><th>Severity</th><th className="text-right">Records</th><th>Examples</th><th><span className="sr-only">Action</span></th></tr></thead>
            <tbody>
              {flagged.map((c) => (
                <tr key={c.key}>
                  <td className="font-medium">{c.label}</td>
                  <td><span className={`badge ${severityLabel[c.severity].className}`}>{severityLabel[c.severity].text}</span></td>
                  <td className="text-right tabular-nums">{c.count}</td>
                  <td className="max-w-md text-muted"><p className="truncate">{c.sample.join(", ")}{c.count > c.sample.length ? `, and ${c.count - c.sample.length} more` : ""}</p></td>
                  <td className="text-right"><Link href={c.href} className="text-sm text-wine hover:underline">Review</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {clean.length > 0 && (
        <section className="card p-5">
          <h2 className="section-title">Passing</h2>
          <p className="text-sm text-muted">These checks found nothing to fix.</p>
          <ul className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            {clean.map((c) => <li key={c.key} className="text-ink/80">{c.label}</li>)}
          </ul>
        </section>
      )}
    </>
  );
}
