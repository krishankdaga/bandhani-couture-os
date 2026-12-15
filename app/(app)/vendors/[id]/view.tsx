"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { AccessDenied } from "@/components/access-denied";
import { ErrorState, LoadingState } from "@/components/async-state";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { api, shortDate } from "@/lib/client";

type Vendor = {
  id: string; name: string; phone: string | null; panNo: string | null; address: string | null;
  email: string | null; notes: string | null; active: boolean; createdAt: string; updatedAt: string;
};

function Field({ label, value, wide = false }: { label: string; value: string | null; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`mt-0.5 text-sm ${value ? "text-ink" : "text-muted"}`}>{value || "Not recorded"}</dd>
    </div>
  );
}

export default function VendorProfilePage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const result = await api<{ vendor: Vendor }>(`/api/vendors/${id}`); setVendor(result.vendor); }
    catch (caught) { setError((caught as Error).message); }
    finally { setLoading(false); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const denied = /permission|access/i.test(error);

  return (
    <>
      <PageHeader title={vendor?.name ?? "Vendor profile"} description={vendor?.phone ?? undefined} action={<Link href="/vendors" className="btn-secondary">Back to vendors</Link>} />

      {loading ? <LoadingState label="Loading vendor..." /> : denied ? <AccessDenied /> : error ? <ErrorState message={error} retry={load} /> : vendor && (
        <section className="card max-w-3xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <h2 className="section-title">Details</h2>
            <StatusBadge value={vendor.active ? "ACTIVE" : "INACTIVE"} />
          </div>
          <dl className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
            <Field label="Phone" value={vendor.phone} />
            <Field label="Email" value={vendor.email} />
            <Field label="PAN" value={vendor.panNo} />
            <Field label="Added" value={shortDate(vendor.createdAt)} />
            <Field label="Address" value={vendor.address} wide />
            {vendor.notes && <Field label="Notes" value={vendor.notes} wide />}
          </dl>
          <p className="mt-6 border-t border-line pt-3 text-xs text-muted">Last updated {shortDate(vendor.updatedAt)}</p>
        </section>
      )}
    </>
  );
}
