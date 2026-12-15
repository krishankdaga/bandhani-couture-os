"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { EmptyState, ErrorState, InlineMessage, LoadingState } from "@/components/async-state";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Drawer } from "@/components/drawer";
import { SearchInput, Select } from "@/components/ui";
import { api, toast } from "@/lib/client";

type Vendor = { id: string; name: string; phone: string | null; panNo: string | null; address: string | null; email: string | null; notes: string | null; active: boolean };
const blank = { name: "", phone: "", panNo: "", address: "", email: "", notes: "", active: true };

export default function VendorsPage() {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(blank);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const filtered = useMemo(
    () => vendors.filter((v) => `${v.name} ${v.phone ?? ""} ${v.panNo ?? ""} ${v.email ?? ""}`.toLowerCase().includes(search.toLowerCase())),
    [vendors, search],
  );

  async function load(select?: string) {
    setLoading(true); setError("");
    try {
      const [result, session] = await Promise.all([
        api<{ vendors: Vendor[] }>("/api/vendors"),
        api<{ user: { permissions: string[] } }>("/api/auth/me"),
      ]);
      setVendors(result.vendors);
      setPermissions(session.user.permissions);
      if (select) { const found = result.vendors.find((v) => v.id === select); if (found) choose(found); }
    } catch (caught) { setError((caught as Error).message); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  function choose(vendor: Vendor | null) {
    setSelectedId(vendor?.id ?? null); setError("");
    if (!vendor) { setForm(blank); return; }
    setForm({ name: vendor.name, phone: vendor.phone ?? "", panNo: vendor.panNo ?? "", address: vendor.address ?? "", email: vendor.email ?? "", notes: vendor.notes ?? "", active: vendor.active });
  }
  function openCreate() { choose(null); setShowForm(true); }
  function openEdit(vendor: Vendor) { choose(vendor); setShowForm(true); }
  function closeForm() { setShowForm(false); setSelectedId(null); setForm(blank); setError(""); }

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const result = await api<{ vendor: Vendor }>(selectedId ? `/api/vendors/${selectedId}` : "/api/vendors", { method: selectedId ? "PATCH" : "POST", body: JSON.stringify(form) });
      toast(selectedId ? "Vendor updated." : "Vendor added.");
      closeForm();
      await load(result.vendor.id);
    } catch (caught) { setError((caught as Error).message); } finally { setSaving(false); }
  }

  const canCreate = permissions.includes("vendors.create");
  const canEdit = permissions.includes("vendors.edit");

  return <>
    <PageHeader title="Vendors" description="Dyers, tailors, embroiderers and suppliers you work with." action={canCreate ? <button className="btn-primary" onClick={openCreate}>Add vendor</button> : undefined} />

    {loading ? <LoadingState label="Loading vendors..." /> : error && !vendors.length ? <ErrorState message={error} retry={() => load()} /> : <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Search vendors by name, phone, PAN or email" className="max-w-md" />
        <p className="text-sm text-muted">{filtered.length} of {vendors.length} {vendors.length === 1 ? "vendor" : "vendors"}</p>
      </div>

      {filtered.length ? (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Vendor</th><th>Phone</th><th>PAN</th><th>Address</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {filtered.map((vendor) => (
                <tr key={vendor.id}>
                  <td className="min-w-48"><Link href={`/vendors/${vendor.id}`} className="font-medium hover:text-wine hover:underline">{vendor.name}</Link></td>
                  <td className="whitespace-nowrap tabular-nums">{vendor.phone || <span className="text-muted">None</span>}</td>
                  <td className="whitespace-nowrap tabular-nums">{vendor.panNo || <span className="text-muted">None</span>}</td>
                  <td className="max-w-xs"><p className="truncate text-muted">{vendor.address || "—"}</p></td>
                  <td><StatusBadge value={vendor.active ? "ACTIVE" : "INACTIVE"} /></td>
                  <td className="text-right">{canEdit && <button onClick={() => openEdit(vendor)} className="text-sm text-wine hover:underline">Edit details</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <EmptyState title={vendors.length ? "No matching vendors" : "No vendors yet"} message={vendors.length ? "No vendors match this search." : "Add your dyers, tailors and suppliers to keep their contact details in one place."} action={canCreate && !vendors.length ? <button className="btn-primary" onClick={openCreate}>Add vendor</button> : undefined} />}
    </>}

    <Drawer
      open={showForm}
      onClose={closeForm}
      title={selectedId ? "Edit vendor" : "New vendor"}
      description="Vendor contact details and identification"
      width="max-w-2xl"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {selectedId && <Link href={`/vendors/${selectedId}`} className="btn-secondary btn-sm mr-auto">View profile</Link>}
          <button type="button" onClick={closeForm} className="btn-secondary btn-sm">Cancel</button>
          <button form="vendor-form" disabled={saving} className="btn-primary btn-sm">{saving ? "Saving..." : selectedId ? "Save vendor" : "Add vendor"}</button>
        </div>
      }
    >
      <form id="vendor-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label htmlFor="vendor-name">Vendor name</label><input id="vendor-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Rajasthan Dyers" /></div>
        <div><label htmlFor="vendor-phone">Phone</label><input id="vendor-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 98765 43210" /></div>
        <div><label htmlFor="vendor-pan">PAN number</label><input id="vendor-pan" value={form.panNo} onChange={(e) => setForm({ ...form, panNo: e.target.value.toUpperCase() })} placeholder="ABCDE1234F" /></div>
        <div><label htmlFor="vendor-email">Email <span className="font-normal text-muted">(optional)</span></label><input id="vendor-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="vendor@example.com" /></div>
        <div><label htmlFor="vendor-status">Status</label><Select id="vendor-status" value={form.active ? "ACTIVE" : "INACTIVE"} onChange={(v) => setForm({ ...form, active: v === "ACTIVE" })} searchable={false} options={[{ value: "ACTIVE", label: "ACTIVE" }, { value: "INACTIVE", label: "INACTIVE" }]} /></div>
        <div className="sm:col-span-2"><label htmlFor="vendor-address">Address</label><textarea id="vendor-address" rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Workshop / billing address" /></div>
        <div className="sm:col-span-2"><label htmlFor="vendor-notes">Notes <span className="font-normal text-muted">(optional)</span></label><textarea id="vendor-notes" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="e.g. specialises in natural-dye bandhani; 7-day turnaround" /></div>
        {error && <div className="sm:col-span-2"><InlineMessage message={error} /></div>}
      </form>
    </Drawer>
  </>;
}
