"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, Menu } from "lucide-react";
import { Sidebar } from "@/components/sidebar";
import { labelForPath, navigationItems } from "@/lib/navigation";
import { canAccessPath } from "@/lib/page-access";
import { AccessDenied } from "@/components/access-denied";
import { GlobalSearch } from "@/components/global-search";
import { NotificationCenter } from "@/components/notification-center";
import { CbosAssistant } from "@/components/cbos-assistant";
import { ToastViewport } from "@/components/toast-viewport";
import { ConfirmProvider, useConfirm } from "@/components/confirm-dialog";
import { humanize } from "@/lib/text";

type ShellUser = { id: string; name: string; email: string; image: string | null; role: string; companyStatus: string; companyRoleName: string | null; permissions: string[] };

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

export function AppShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  return (
    <ConfirmProvider>
      <AppShellInner user={user}>{children}</AppShellInner>
    </ConfirmProvider>
  );
}

function AppShellInner({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  const { confirm } = useConfirm();
  const pathname = usePathname();
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const pageLabel = labelForPath(pathname);
  // A "detail" page is a nested route that is NOT itself a known nav destination
  // (e.g. /orders/abc123), so /production/command-center stays a top-level page.
  const isKnownPage = navigationItems.some((item) => item.href === pathname);
  const detailPage = !isKnownPage && pathname.split("/").filter(Boolean).length > 1;
  // The authoritative check runs on the server (components/page-guard.tsx, from
  // each section's layout). This mirror of the same rules (lib/page-access.ts)
  // only keeps the UI consistent during client-side navigation.
  const canViewPage = canAccessPath(user, pathname);
  const sidebarPermissions = user.companyStatus === "OWNER"
    ? user.permissions
    : user.permissions.filter((permission) => !permission.startsWith("employees.") && !permission.startsWith("roles."));

  useEffect(() => {
    function close(event: MouseEvent) { if (!menuRef.current?.contains(event.target as Node)) setProfileOpen(false); }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  async function logout() {
    if (!(await confirm({ title: "Sign out?", message: "You'll need to sign in again to get back into Couture OS.", confirmLabel: "Sign out" }))) return;
    setLoggingOut(true);
    try { await fetch("/api/auth/logout", { method: "POST" }); }
    finally { router.push("/login"); router.refresh(); }
  }

  const roleLabel = user.companyRoleName ?? humanize(user.role);
  const showAssistant = (user.companyStatus === "OWNER" || user.permissions.includes("reports.view")) && !pathname.startsWith("/assistant");
  const section = pathname.split("/").filter(Boolean)[0];

  return <div className="flex min-h-screen bg-sand">
    <Sidebar permissions={sidebarPermissions} companyStatus={user.companyStatus} mobileOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
    <div className="min-w-0 flex-1">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-white px-4 md:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button aria-label="Open navigation" className="-ml-1 rounded-md p-1.5 text-muted hover:bg-stone-100 lg:hidden" onClick={() => setSidebarOpen(true)}><Menu size={20} /></button>
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
            {detailPage
              ? <><Link href={`/${section}`} className="text-muted hover:text-ink">{pageLabel}</Link><span aria-hidden className="text-stone-300">/</span><span className="truncate font-medium text-ink">Details</span></>
              : <span className="truncate font-medium text-ink">{pageLabel}</span>}
          </nav>
        </div>

        {/* Centred on the full viewport: the header sits right of the 240px
            sidebar on lg+, so shift left by half the sidebar width. */}
        <div className="flex shrink-0 justify-center lg:-translate-x-[120px]"><GlobalSearch /></div>

        <div className="flex flex-1 items-center justify-end gap-1">
          {showAssistant && <CbosAssistant />}
          <NotificationCenter />
          <div ref={menuRef} className="relative ml-1">
            <button aria-expanded={profileOpen} aria-haspopup="menu" aria-label="Account menu" onClick={() => setProfileOpen(!profileOpen)} className="flex items-center gap-2 rounded-md p-1 pr-1.5 hover:bg-stone-100">
              {user.image
                ? <img src={user.image} alt="" className="h-8 w-8 rounded-md object-cover" />
                : <span className="grid h-8 w-8 place-items-center rounded-md bg-wine text-xs font-semibold text-white">{initials(user.name)}</span>}
              <span className="hidden text-left leading-tight md:block"><span className="block max-w-36 truncate text-sm font-medium">{user.name}</span><span className="block max-w-36 truncate text-xs text-muted">{roleLabel}</span></span>
              <ChevronDown size={14} className="text-stone-400" />
            </button>
            {profileOpen && <div role="menu" className="absolute right-0 mt-2 w-60 overflow-hidden rounded-lg border border-line bg-white shadow-pop animate-scale-in">
              <div className="border-b border-line px-4 py-3"><p className="text-sm font-medium">{user.name}</p><p className="mt-0.5 truncate text-xs text-muted">{user.email}</p></div>
              <div className="p-1">
                {user.permissions.includes("audit.view") && <Link role="menuitem" href="/audit-logs" onClick={() => setProfileOpen(false)} className="block rounded-md px-3 py-2 text-sm hover:bg-stone-100">Audit logs</Link>}
                <Link role="menuitem" href="/settings" onClick={() => setProfileOpen(false)} className="block rounded-md px-3 py-2 text-sm hover:bg-stone-100">{user.permissions.includes("settings.view") ? "Settings" : "Profile & password"}</Link>
              </div>
              <div className="border-t border-line p-1"><button role="menuitem" disabled={loggingOut} onClick={logout} className="block w-full rounded-md px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50">{loggingOut ? "Signing out..." : "Sign out"}</button></div>
            </div>}
          </div>
        </div>
      </header>
      <main className="min-w-0 px-4 py-6 md:px-6 lg:px-8 lg:py-8">
        <div className="mx-auto max-w-[1440px]">{canViewPage ? children : <AccessDenied />}</div>
      </main>
    </div>
    <ToastViewport />
  </div>;
}
