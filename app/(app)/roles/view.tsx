"use client";

import { useEffect, useState } from "react";
import { EmptyState, ErrorState, InlineMessage, LoadingState } from "@/components/async-state";
import { PageHeader } from "@/components/page-header";
import { PermissionChecklist } from "@/components/permission-checklist";
import { Drawer } from "@/components/drawer";
import { api, toast } from "@/lib/client";

type RoleItem = { id: string; name: string; description: string | null; isSystem: boolean; permissions: Array<{ permission: string }>; _count?: { users: number } };
const blank = { name: "", description: "", permissions: [] as string[] };

export default function RolesPage() {
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(blank);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function load(select?: string) {
    setLoading(true); setError("");
    try {
      const data = await api<{ roles: RoleItem[] }>("/api/roles");
      setRoles(data.roles);
      if (select) { const role = data.roles.find((item) => item.id === select); if (role) selectRole(role); }
    } catch (caught) { setError((caught as Error).message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  function selectRole(role: RoleItem) {
    setSelectedId(role.id);
    setForm({ name: role.name, description: role.description ?? "", permissions: role.permissions.map((item) => item.permission) });
  }
  function openCreate() { setSelectedId(null); setForm(blank); setError(""); setShowForm(true); }
  function openEdit(role: RoleItem) { selectRole(role); setError(""); setShowForm(true); }
  function closeForm() { setShowForm(false); setSelectedId(null); setForm(blank); setError(""); }

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const result = await api<{ role: RoleItem }>(selectedId ? `/api/roles/${selectedId}` : "/api/roles", { method: selectedId ? "PATCH" : "POST", body: JSON.stringify(form) });
      toast(selectedId ? "Role access updated." : "Role created.");
      setShowForm(false);
      await load(result.role.id);
      setShowForm(false);
    } catch (caught) { setError((caught as Error).message); }
    finally { setSaving(false); }
  }

  return <>
    <PageHeader title="Roles & access" description="Reusable roles that decide what each person can see and do." action={<button className="btn-primary" onClick={openCreate}>New role</button>} />

    {loading ? <LoadingState label="Loading roles..." /> : error && !roles.length ? <ErrorState message={error} retry={() => load()} /> : roles.length ? (
      <div className="table-wrap">
        <table>
          <thead><tr><th>Role</th><th className="text-right">Permissions</th><th className="text-right">People</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {roles.map((role) => (
              <tr key={role.id}>
                <td className="min-w-64">
                  <span className="font-medium">{role.name}</span>{role.isSystem && <span className="ml-2 text-xs text-muted">Built in</span>}
                  {role.description && <p className="max-w-xl truncate text-xs text-muted">{role.description}</p>}
                </td>
                <td className="text-right tabular-nums">{role.permissions.length}</td>
                <td className="text-right tabular-nums">{role._count?.users ?? 0}</td>
                <td className="text-right"><button onClick={() => openEdit(role)} className="text-sm text-wine hover:underline">Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : <EmptyState title="No roles yet" message="Create your first company role to control access." action={<button className="btn-primary" onClick={openCreate}>New role</button>} />}

    <Drawer
      open={showForm}
      onClose={closeForm}
      title={selectedId ? "Edit role" : "New role"}
      description="Choose exactly which actions this role can perform."
      width="max-w-3xl"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={closeForm} className="btn-secondary btn-sm">Cancel</button>
          <button form="role-form" disabled={saving} className="btn-primary btn-sm">{saving ? "Saving..." : selectedId ? "Save role" : "Create role"}</button>
        </div>
      }
    >
      <form id="role-form" onSubmit={submit} className="space-y-5">
        <div className="grid gap-4 md:grid-cols-2">
          <div><label>Role name</label><input required minLength={2} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Store Manager" /></div>
          <div><label>Description</label><input value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Manages store sales and daily operations" /></div>
        </div>
        <div className="border-t border-stone-100 pt-5">
          <h2 className="section-title">Module permissions</h2>
          <p className="mb-4 mt-1 text-xs text-muted">Changes apply to assigned users after they refresh the app.</p>
          <PermissionChecklist value={form.permissions} onChange={(permissions) => setForm({ ...form, permissions })} />
        </div>
        {error && <InlineMessage message={error} />}
      </form>
    </Drawer>
  </>;
}
