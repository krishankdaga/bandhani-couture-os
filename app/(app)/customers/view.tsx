"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { EmptyState, ErrorState, InlineMessage, LoadingState } from "@/components/async-state";
import { PageHeader } from "@/components/page-header";
import { StatCard, StatStrip, SearchInput, Select } from "@/components/ui";
import { Drawer } from "@/components/drawer";
import { api, toast } from "@/lib/client";

type Store = { id: string; name: string };
type Customer = {
  id: string; name: string; phone: string; email: string | null; address: string | null;
  storeId: string; preferences: string[] | null; store: { name: string } | null;
  _count?: { orders: number; interactions: number };
};
const blank = { name: "", phone: "", email: "", address: "", storeId: "", preferences: "" };

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  async function loadCustomers(q = "") {
    const data = await api<{ customers: Customer[] }>(`/api/customers${q ? `?search=${encodeURIComponent(q)}` : ""}`);
    setCustomers(data.customers || []);
  }

  async function loadAll() {
    setLoading(true); setError("");
    try {
      const [meta, session] = await Promise.all([
        api<{ stores: Store[] }>("/api/meta"),
        api<{ user: { permissions: string[] } }>("/api/auth/me"),
      ]);
      setStores(meta.stores || []);
      setPermissions(session.user.permissions || []);
      await loadCustomers("");
    } catch (caught) { setError((caught as Error).message); } finally { setLoading(false); }
  }
  useEffect(() => { loadAll(); }, []);

  // Debounced server-side search.
  useEffect(() => {
    if (loading) return;
    const timer = setTimeout(() => { loadCustomers(search).catch((e) => setError((e as Error).message)); }, 300);
    return () => clearTimeout(timer);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  function openCreate() {
    setEditingId(null);
    setForm({ ...blank, storeId: stores[0]?.id ?? "" });
    setFormError(""); setShowForm(true);
  }
  function openEdit(customer: Customer) {
    setEditingId(customer.id);
    setForm({
      name: customer.name ?? "", phone: customer.phone ?? "", email: customer.email ?? "",
      address: customer.address ?? "", storeId: customer.storeId || stores[0]?.id || "",
      preferences: Array.isArray(customer.preferences) ? customer.preferences.join(", ") : "",
    });
    setFormError(""); setShowForm(true);
  }
  function closeForm() { setShowForm(false); setEditingId(null); setForm(blank); setFormError(""); }

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setFormError("");
    try {
      await api(editingId ? `/api/customers/${editingId}` : "/api/customers", {
        method: editingId ? "PATCH" : "POST",
        body: JSON.stringify(form),
      });
      const wasEditing = Boolean(editingId);
      closeForm();
      await loadCustomers(search);
      toast(wasEditing ? "Customer updated." : "Customer created.");
    } catch (caught) { setFormError((caught as Error).message); } finally { setSaving(false); }
  }

  const stats = useMemo(() => ({
    total: customers.length,
    withAddress: customers.filter((c) => c.address).length,
    withOrders: customers.filter((c) => (c._count?.orders ?? 0) > 0).length,
  }), [customers]);
  const canCreate = permissions.includes("customers.create");
  const canEdit = permissions.includes("customers.edit");

  return (
    <>
      <PageHeader
        title="Customers"
        description="Contact details, preferences and addresses for every client."
        action={<>
          <a href="/api/export/customers" className="btn-secondary">Export CSV</a>
          {canCreate && <button onClick={openCreate} className="btn-primary">Add customer</button>}
        </>}
      />

      {loading ? <LoadingState label="Loading customers..." rows={3} /> : error && !customers.length ? <ErrorState message={error} retry={loadAll} /> : (
        <>
          <StatStrip className="grid-cols-2 sm:grid-cols-3">
            <StatCard className="col-span-2 sm:col-span-1" label="Customers" value={stats.total} />
            <StatCard label="With an address" value={stats.withAddress} />
            <StatCard label="With orders" value={stats.withOrders} />
          </StatStrip>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <SearchInput value={search} onChange={setSearch} placeholder="Search name, phone, email or address" className="max-w-md" />
            <p className="text-sm text-muted">{customers.length} {customers.length === 1 ? "customer" : "customers"}{search ? " match" : ""}</p>
          </div>

          {customers.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Customer</th><th>Phone</th><th>Store</th><th>Address</th><th className="text-right">Orders</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {customers.map((customer) => (
                    <tr key={customer.id}>
                      <td className="min-w-48"><Link href={`/customers/${customer.id}`} className="font-medium hover:text-wine hover:underline">{customer.name}</Link>{customer.email && <p className="text-xs text-muted">{customer.email}</p>}</td>
                      <td className="whitespace-nowrap tabular-nums">{customer.phone}</td>
                      <td className="whitespace-nowrap text-muted">{customer.store?.name || "No store"}</td>
                      <td className="max-w-xs"><p className="truncate text-muted">{customer.address || "—"}</p></td>
                      <td className="text-right tabular-nums">{customer._count?.orders ?? 0}</td>
                      <td className="text-right">{canEdit && <button onClick={() => openEdit(customer)} className="text-sm text-wine hover:underline">Edit contact</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title={search ? "No matching customers" : "No customers yet"}
              message={search ? "Try a phone number or part of the name." : canCreate ? "Add your first customer to start recording preferences, measurements and orders." : "No customers are visible with your current access."}
              action={canCreate && !search ? <button className="btn-primary" onClick={openCreate}>Add customer</button> : undefined}
            />
          )}
        </>
      )}

      <Drawer
        open={showForm}
        onClose={closeForm}
        title={editingId ? "Edit customer" : "New customer"}
        description="Customer contact details, store and preferences"
        width="max-w-2xl"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {editingId && <Link href={`/customers/${editingId}`} className="btn-ghost btn-sm mr-auto">View customer</Link>}
            <button type="button" onClick={closeForm} className="btn-secondary btn-sm">Cancel</button>
            <button form="customer-form" disabled={saving} className="btn-primary btn-sm">{saving ? "Saving..." : editingId ? "Save customer" : "Add customer"}</button>
          </div>
        }
      >
        <form id="customer-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><label>Customer name</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Priya Sharma" /></div>
          <div><label>Phone</label><input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 98765 43210" /></div>
          <div><label>Email <span className="font-normal text-muted">(optional)</span></label><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="priya@example.com" /></div>
          <div className="sm:col-span-2"><label>Store</label><Select value={form.storeId} onChange={(v) => setForm({ ...form, storeId: v })} placeholder="Select a store" options={stores.map((store) => ({ value: store.id, label: store.name }))} /></div>
          <div className="sm:col-span-2"><label>Address <span className="font-normal text-muted">(optional)</span></label><textarea rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Full customer address" /></div>
          <div className="sm:col-span-2"><label>Preferences <span className="font-normal text-muted">(comma separated)</span></label><input value={form.preferences} onChange={(e) => setForm({ ...form, preferences: e.target.value })} placeholder="bridal, red, lehenga, high value" /></div>
          {formError && <div className="sm:col-span-2"><InlineMessage message={formError} /></div>}
        </form>
      </Drawer>
    </>
  );
}
