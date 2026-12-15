"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { InlineMessage, LoadingState } from "@/components/async-state";
import { Drawer } from "@/components/drawer";
import { api, money, toast } from "@/lib/client";
import { humanize } from "@/lib/text";

// Named business-profile fields backed by the generic key/value settings store —
// owners edit recognisable fields instead of raw config keys.
const BUSINESS_FIELDS: Array<{ key: string; label: string; placeholder?: string; type?: "text" | "tel" | "email" | "url" | "textarea"; hint?: string }> = [
  { key: "business_name", label: "Business name", placeholder: "Bandhani & Siddhartha Daga", hint: "Shown across the workspace and on documents." },
  { key: "legal_name", label: "Legal / registered name", placeholder: "Siddhartha Daga Couture Pvt. Ltd." },
  { key: "gst_number", label: "GSTIN", placeholder: "24ABCDE1234F1Z5" },
  { key: "contact_phone", label: "Contact phone", placeholder: "+91 98765 43210", type: "tel" },
  { key: "contact_email", label: "Contact email", placeholder: "atelier@bandhaniindia.com", type: "email" },
  { key: "website", label: "Website", placeholder: "https://bandhaniindia.com", type: "url" },
  { key: "invoice_prefix", label: "Invoice number prefix", placeholder: "SDC-", hint: "Prepended to generated invoice numbers." },
  { key: "address", label: "Registered address", placeholder: "Atelier address for invoices", type: "textarea" },
  { key: "invoice_terms", label: "Invoice footer / terms", placeholder: "Payment terms, return policy, thank-you note…", type: "textarea" },
];
const BUSINESS_KEYS = new Set(BUSINESS_FIELDS.map((f) => f.key));

type Me = { id: string; name: string; email: string; image: string | null; companyStatus: string; permissions: string[] };
type Setting = { id: string; key: string; value: unknown };
type StoreRecord = { id: string; name: string; code: string; location: string | null; _count: { users: number; customers: number; orders: number } };
type StoreEmployee = { id: string; name: string; email: string; role: string; companyStatus: string; companyRole: { name: string } | null };
type StoreDetail = { store: StoreRecord; employees: StoreEmployee[]; performance: { totalOrders: number; activeOrders: number; deliveredOrders: number; totalRevenue: number; totalCollected: number; outstanding: number } };

function resizeImage(file: File, max = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Your browser cannot process this image"));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => reject(new Error("That file could not be read as an image"));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error("That file could not be read"));
    reader.readAsDataURL(file);
  });
}

function toBusinessValues(settings: Setting[]) {
  const map: Record<string, string> = {};
  settings.forEach((s) => { map[s.key] = typeof s.value === "string" ? s.value : JSON.stringify(s.value); });
  return map;
}

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
}

export default function SettingsPage() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [settings, setSettings] = useState<Setting[]>([]);
  const [stores, setStores] = useState<StoreRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<"account" | "stores" | "business">("account");
  const [showPwd, setShowPwd] = useState(false);
  const [editingBiz, setEditingBiz] = useState(false);

  const [name, setName] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState("");

  const [pwd, setPwd] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdError, setPwdError] = useState("");

  const [biz, setBiz] = useState<Record<string, string>>({});
  const [savingSetting, setSavingSetting] = useState(false);

  const [storeForm, setStoreForm] = useState({ name: "", code: "", location: "" });
  const [savingStore, setSavingStore] = useState(false);
  const [storeError, setStoreError] = useState("");
  const [showStoreForm, setShowStoreForm] = useState(false);

  // Store expand / edit
  const [expandedStoreId, setExpandedStoreId] = useState<string | null>(null);
  const [storeDetail, setStoreDetail] = useState<StoreDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [editingStoreId, setEditingStoreId] = useState<string | null>(null);
  const [editStoreForm, setEditStoreForm] = useState({ name: "", location: "" });
  const [savingEditStore, setSavingEditStore] = useState(false);
  const [editStoreError, setEditStoreError] = useState("");

  const isOwner = me?.companyStatus === "OWNER";
  const canEditBusiness = me?.permissions.includes("settings.edit") ?? false;

  async function load() {
    setLoading(true);
    try {
      const meResult = await api<{ user: Me }>("/api/auth/me");
      setMe(meResult.user);
      setName(meResult.user.name);
      setImage(meResult.user.image);
      try {
        const [settingsData, storesData] = await Promise.all([
          api<{ settings: Setting[] }>("/api/settings"),
          api<{ stores: StoreRecord[] }>("/api/stores"),
        ]);
        const loaded = settingsData.settings || [];
        setSettings(loaded);
        setBiz(toBusinessValues(loaded));
        setStores(storesData.stores || []);
      } catch {
        setSettings([]);
      }
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setProfileError("");
    try {
      setImage(await resizeImage(file));
    } catch (caught) {
      setProfileError((caught as Error).message);
    }
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    setSavingProfile(true);
    setProfileError("");
    try {
      await api("/api/profile", { method: "PATCH", body: JSON.stringify({ name, image: image ?? "" }) });
      toast("Profile updated.");
      router.refresh();
      await load();
    } catch (caught) {
      setProfileError((caught as Error).message);
    } finally {
      setSavingProfile(false);
    }
  }

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    if (pwd.newPassword !== pwd.confirm) { setPwdError("New password and confirmation do not match."); return; }
    setSavingPwd(true);
    setPwdError("");
    try {
      await api("/api/profile/password", { method: "POST", body: JSON.stringify({ currentPassword: pwd.currentPassword, newPassword: pwd.newPassword }) });
      toast("Password changed.");
      setPwd({ currentPassword: "", newPassword: "", confirm: "" });
      setShowPwd(false);
    } catch (caught) {
      setPwdError((caught as Error).message);
    } finally {
      setSavingPwd(false);
    }
  }

  async function saveBusinessProfile(event: React.FormEvent) {
    event.preventDefault();
    setSavingSetting(true);
    try {
      // Upsert each named field through the same key/value endpoint.
      await Promise.all(
        BUSINESS_FIELDS.map((field) =>
          api("/api/settings", { method: "POST", body: JSON.stringify({ key: field.key, value: (biz[field.key] ?? "").trim() }) }),
        ),
      );
      toast("Business profile saved.");
      setEditingBiz(false);
      await load();
    } catch (caught) {
      toast((caught as Error).message, "error");
    } finally {
      setSavingSetting(false);
    }
  }

  async function createStore(event: React.FormEvent) {
    event.preventDefault();
    setSavingStore(true);
    setStoreError("");
    try {
      await api("/api/stores", { method: "POST", body: JSON.stringify(storeForm) });
      toast("Store created.");
      setStoreForm({ name: "", code: "", location: "" });
      setShowStoreForm(false);
      await load();
    } catch (caught) {
      setStoreError((caught as Error).message);
    } finally {
      setSavingStore(false);
    }
  }

  async function toggleStoreDetail(storeId: string) {
    if (expandedStoreId === storeId) { setExpandedStoreId(null); setStoreDetail(null); return; }
    setExpandedStoreId(storeId);
    setStoreDetail(null);
    setLoadingDetail(true);
    try {
      setStoreDetail(await api<StoreDetail>(`/api/stores/${storeId}`));
    } catch { /* swallow — store detail is optional UI */ } finally { setLoadingDetail(false); }
  }

  function openEditStore(s: StoreRecord) {
    setEditingStoreId(s.id);
    setEditStoreForm({ name: s.name, location: s.location ?? "" });
    setEditStoreError("");
  }

  async function saveEditStore(event: React.FormEvent) {
    event.preventDefault();
    if (!editingStoreId) return;
    setSavingEditStore(true); setEditStoreError("");
    try {
      await api(`/api/stores/${editingStoreId}`, { method: "PATCH", body: JSON.stringify(editStoreForm) });
      toast("Store updated.");
      setEditingStoreId(null);
      await load();
    } catch (caught) {
      setEditStoreError((caught as Error).message);
    } finally { setSavingEditStore(false); }
  }

  function closePassword() { setShowPwd(false); setPwd({ currentPassword: "", newPassword: "", confirm: "" }); setPwdError(""); }
  function cancelBusiness() { setEditingBiz(false); setBiz(toBusinessValues(settings)); }

  const header = <PageHeader title="Settings" description="Your account, and for owners, the stores and business details." />;
  if (loading) return <>{header}<LoadingState label="Loading your settings..." rows={3} /></>;

  const tabs = [
    { id: "account" as const, label: "Account" },
    ...(isOwner ? [{ id: "stores" as const, label: "Stores" }] : []),
    ...(canEditBusiness ? [{ id: "business" as const, label: "Business profile" }] : []),
  ];
  const activeTab = tabs.some((t) => t.id === tab) ? tab : "account";
  const otherSettings = settings.filter((setting) => !BUSINESS_KEYS.has(setting.key));
  const editingStore = stores.find((store) => store.id === editingStoreId) ?? null;
  const viewingStore = stores.find((store) => store.id === expandedStoreId) ?? null;

  return (
    <>
      {header}

      {tabs.length > 1 && (
        <nav className="mb-6 flex gap-1 border-b border-line" role="tablist" aria-label="Settings sections">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              onClick={() => setTab(t.id)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm transition-colors ${activeTab === t.id ? "border-wine font-medium text-ink" : "border-transparent text-muted hover:text-ink"}`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      )}

      <div className="max-w-4xl">
        {activeTab === "account" && (
          <section className="card divide-y divide-line">
            <form onSubmit={saveProfile} className="grid gap-6 p-6 md:grid-cols-[220px_1fr]">
              <div>
                <h2 className="section-title">Profile</h2>
                <p className="mt-0.5 text-sm text-muted">Your name and picture as your team sees them.</p>
              </div>
              <div className="max-w-md space-y-4">
                <div className="flex items-center gap-4">
                  {image
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={image} alt="Profile picture" className="h-14 w-14 rounded-md object-cover ring-1 ring-line" />
                    : <span className="grid h-14 w-14 place-items-center rounded-md bg-wine text-base font-semibold text-white">{initials(name || me?.name || "?")}</span>}
                  <div>
                    <div className="flex items-center gap-3">
                      <button type="button" onClick={() => fileRef.current?.click()} className="btn-secondary btn-sm">{image ? "Change picture" : "Upload picture"}</button>
                      {image && <button type="button" onClick={() => setImage(null)} className="text-sm text-red-700 hover:underline">Remove</button>}
                    </div>
                    <p className="mt-1.5 text-xs text-muted">PNG or JPG, resized automatically.</p>
                  </div>
                  <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0])} />
                </div>
                <div><label htmlFor="settings-name">Full name</label><input id="settings-name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} /></div>
                <div>
                  <label htmlFor="settings-email">Email</label>
                  <input id="settings-email" value={me?.email ?? ""} disabled />
                  <p className="mt-1 text-xs text-muted">Ask the owner if your sign-in email needs to change.</p>
                </div>
                {profileError && <InlineMessage message={profileError} />}
                <button disabled={savingProfile} className="btn-primary">{savingProfile ? "Saving..." : "Save profile"}</button>
              </div>
            </form>

            <div className="grid gap-6 p-6 md:grid-cols-[220px_1fr]">
              <div>
                <h2 className="section-title">Password</h2>
                <p className="mt-0.5 text-sm text-muted">Changing it signs you out on your other devices.</p>
              </div>
              <div className="max-w-md">
                {!showPwd ? (
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm tracking-[0.2em] text-muted" aria-hidden>••••••••</span>
                    <button type="button" onClick={() => setShowPwd(true)} aria-expanded={false} className="btn-secondary btn-sm">Change password</button>
                  </div>
                ) : (
                  <form id="password-form" onSubmit={changePassword} className="space-y-4">
                    <div><label htmlFor="pwd-current">Current password</label><input id="pwd-current" type="password" autoComplete="current-password" autoFocus value={pwd.currentPassword} onChange={(e) => setPwd({ ...pwd, currentPassword: e.target.value })} required /></div>
                    <div><label htmlFor="pwd-new">New password</label><input id="pwd-new" type="password" autoComplete="new-password" minLength={8} value={pwd.newPassword} onChange={(e) => setPwd({ ...pwd, newPassword: e.target.value })} required /><p className="mt-1 text-xs text-muted">At least 8 characters. Don&apos;t reuse a password from another site.</p></div>
                    <div><label htmlFor="pwd-confirm">Confirm new password</label><input id="pwd-confirm" type="password" autoComplete="new-password" minLength={8} value={pwd.confirm} onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })} required /></div>
                    {pwdError && <InlineMessage message={pwdError} />}
                    <div className="flex gap-2">
                      <button disabled={savingPwd} className="btn-primary">{savingPwd ? "Updating..." : "Update password"}</button>
                      <button type="button" onClick={closePassword} className="btn-secondary">Cancel</button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </section>
        )}

        {activeTab === "stores" && isOwner && (
          <section>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <p className="text-sm text-muted">Each store has its own customers, staff and orders.</p>
              <button type="button" onClick={() => { setStoreError(""); setShowStoreForm(true); }} className="btn-primary btn-sm">Add store</button>
            </div>
            {stores.length ? (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Store</th><th>Location</th><th className="text-right">Staff</th><th className="text-right">Customers</th><th className="text-right">Orders</th><th><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {stores.map((store) => (
                      <tr key={store.id}>
                        <td className="whitespace-nowrap"><button type="button" onClick={() => toggleStoreDetail(store.id)} className="font-medium hover:text-wine hover:underline">{store.name}</button><span className="ml-2 text-xs text-muted">{store.code}</span></td>
                        <td className="text-muted">{store.location || "—"}</td>
                        <td className="text-right tabular-nums">{store._count.users}</td>
                        <td className="text-right tabular-nums">{store._count.customers}</td>
                        <td className="text-right tabular-nums">{store._count.orders}</td>
                        <td className="whitespace-nowrap text-right">
                          <button type="button" onClick={() => toggleStoreDetail(store.id)} className="text-sm text-wine hover:underline">Details</button>
                          <button type="button" onClick={() => openEditStore(store)} className="ml-4 text-sm text-wine hover:underline">Edit</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="card p-6 text-sm text-muted">No stores yet. Add your first boutique to start assigning staff and customers.</p>}
          </section>
        )}

        {activeTab === "business" && canEditBusiness && (
          <section className="card">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-6 py-4">
              <div>
                <h2 className="section-title">Business profile</h2>
                <p className="mt-0.5 text-sm text-muted">Shown across the workspace and on documents such as invoices.</p>
              </div>
              {!editingBiz && <button type="button" onClick={() => setEditingBiz(true)} className="btn-secondary btn-sm">Edit</button>}
            </div>
            {!editingBiz ? (
              <dl className="grid gap-x-8 gap-y-5 p-6 md:grid-cols-2">
                {BUSINESS_FIELDS.map((field) => (
                  <div key={field.key} className={field.type === "textarea" ? "md:col-span-2" : ""}>
                    <dt className="text-xs text-muted">{field.label}</dt>
                    <dd className={`mt-0.5 whitespace-pre-line text-sm ${biz[field.key]?.trim() ? "text-ink" : "text-stone-400"}`}>{biz[field.key]?.trim() || "Not set"}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <form onSubmit={saveBusinessProfile} className="p-6">
                <div className="grid gap-4 md:grid-cols-2">
                  {BUSINESS_FIELDS.map((field) => (
                    <div key={field.key} className={field.type === "textarea" ? "md:col-span-2" : ""}>
                      <label htmlFor={`biz-${field.key}`}>{field.label}</label>
                      {field.type === "textarea" ? (
                        <textarea id={`biz-${field.key}`} rows={3} value={biz[field.key] ?? ""} placeholder={field.placeholder} onChange={(e) => setBiz((prev) => ({ ...prev, [field.key]: e.target.value }))} />
                      ) : (
                        <input id={`biz-${field.key}`} type={field.type ?? "text"} value={biz[field.key] ?? ""} placeholder={field.placeholder} onChange={(e) => setBiz((prev) => ({ ...prev, [field.key]: e.target.value }))} />
                      )}
                      {field.hint && <p className="mt-1 text-xs text-muted">{field.hint}</p>}
                    </div>
                  ))}
                </div>
                <div className="mt-6 flex gap-2 border-t border-line pt-4">
                  <button disabled={savingSetting} className="btn-primary">{savingSetting ? "Saving..." : "Save business profile"}</button>
                  <button type="button" onClick={cancelBusiness} className="btn-secondary">Cancel</button>
                </div>
              </form>
            )}

            {/* Custom keys that are not named fields stay visible (read-only) so nothing is lost. */}
            {otherSettings.length > 0 && (
              <div className="border-t border-line px-6 py-4">
                <h3 className="text-sm font-medium">Other settings</h3>
                <dl className="mt-2 divide-y divide-stone-100">
                  {otherSettings.map((setting) => (
                    <div key={setting.id} className="grid gap-1 py-2 sm:grid-cols-[220px_1fr]">
                      <dt className="text-xs text-muted">{humanize(setting.key)}</dt>
                      <dd className="break-words text-sm">{typeof setting.value === "string" ? setting.value : JSON.stringify(setting.value)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </section>
        )}
      </div>

      <Drawer
        open={showStoreForm}
        onClose={() => { setShowStoreForm(false); setStoreError(""); }}
        title="New store"
        description="Add a boutique location."
        footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => { setShowStoreForm(false); setStoreError(""); }} className="btn-secondary btn-sm">Cancel</button><button form="store-create-form" disabled={savingStore} className="btn-primary btn-sm">{savingStore ? "Creating..." : "Create store"}</button></div>}
      >
        <form id="store-create-form" onSubmit={createStore} className="space-y-4">
          <div><label htmlFor="store-name">Store name</label><input id="store-name" value={storeForm.name} onChange={(e) => setStoreForm({ ...storeForm, name: e.target.value })} placeholder="Mumbai Flagship" required minLength={2} /></div>
          <div><label htmlFor="store-code">Store code</label><input id="store-code" value={storeForm.code} onChange={(e) => setStoreForm({ ...storeForm, code: e.target.value.toUpperCase() })} placeholder="MUM-01" required minLength={2} maxLength={20} /><p className="mt-1 text-xs text-muted">A short unique code, such as AMD-HQ or MUM-01. It can&apos;t be changed later.</p></div>
          <div><label htmlFor="store-location">City</label><input id="store-location" value={storeForm.location} onChange={(e) => setStoreForm({ ...storeForm, location: e.target.value })} placeholder="Mumbai" /></div>
          {storeError && <InlineMessage message={storeError} />}
        </form>
      </Drawer>

      <Drawer
        open={!!editingStore}
        onClose={() => setEditingStoreId(null)}
        title={editingStore ? `Edit ${editingStore.name}` : "Edit store"}
        description={editingStore ? `Store code ${editingStore.code}` : undefined}
        footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setEditingStoreId(null)} className="btn-secondary btn-sm">Cancel</button><button form="store-edit-form" disabled={savingEditStore} className="btn-primary btn-sm">{savingEditStore ? "Saving..." : "Save store"}</button></div>}
      >
        <form id="store-edit-form" onSubmit={saveEditStore} className="space-y-4">
          <div><label htmlFor="edit-store-name">Store name</label><input id="edit-store-name" value={editStoreForm.name} onChange={(e) => setEditStoreForm({ ...editStoreForm, name: e.target.value })} required minLength={2} /></div>
          <div><label htmlFor="edit-store-location">City</label><input id="edit-store-location" value={editStoreForm.location} onChange={(e) => setEditStoreForm({ ...editStoreForm, location: e.target.value })} placeholder="Ahmedabad" /></div>
          {editStoreError && <InlineMessage message={editStoreError} />}
        </form>
      </Drawer>

      <Drawer
        open={!!viewingStore}
        onClose={() => { setExpandedStoreId(null); setStoreDetail(null); }}
        title={viewingStore?.name ?? "Store"}
        description={viewingStore ? [viewingStore.code, viewingStore.location].filter(Boolean).join(", ") : undefined}
        footer={viewingStore ? <div className="flex justify-end"><button type="button" onClick={() => { const store = viewingStore; setExpandedStoreId(null); setStoreDetail(null); openEditStore(store); }} className="btn-secondary btn-sm">Edit store</button></div> : undefined}
      >
        {loadingDetail && <LoadingState label="Loading store details..." rows={3} />}
        {storeDetail && viewingStore && storeDetail.store.id === viewingStore.id && (
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-medium">Performance</h3>
              <dl className="mt-2 divide-y divide-stone-100">
                {([
                  ["Total orders", storeDetail.performance.totalOrders],
                  ["Active orders", storeDetail.performance.activeOrders],
                  ["Delivered", storeDetail.performance.deliveredOrders],
                  ["Revenue", money(storeDetail.performance.totalRevenue)],
                  ["Collected", money(storeDetail.performance.totalCollected)],
                  ["Outstanding", money(storeDetail.performance.outstanding)],
                ] as const).map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-4 py-2"><dt className="text-sm text-muted">{label}</dt><dd className="text-sm font-medium tabular-nums">{value}</dd></div>
                ))}
              </dl>
            </div>
            <div>
              <h3 className="text-sm font-medium">Staff <span className="font-normal text-muted">({storeDetail.employees.length})</span></h3>
              {storeDetail.employees.length ? (
                <ul className="mt-2 divide-y divide-stone-100">
                  {storeDetail.employees.map((employee) => (
                    <li key={employee.id} className="flex items-baseline justify-between gap-4 py-2">
                      <span className="text-sm font-medium">{employee.name}</span>
                      <span className="text-xs text-muted">{employee.companyRole?.name ?? humanize(employee.role)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-muted">No staff are assigned to this store.</p>}
            </div>
          </div>
        )}
      </Drawer>
    </>
  );
}
