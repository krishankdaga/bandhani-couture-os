import type { Permission } from "@/lib/permissions";

/**
 * Who may open each page. This one table drives both the server-side page
 * guards (components/page-guard.tsx, rendered by each section's layout) and the
 * client shell, so the two can never disagree. tests/page-access.test.ts fails
 * if a page exists that is not covered by a guarded layout.
 */
export type PageAccess =
  | { kind: "authenticated" }
  | { kind: "permission"; permission: Permission }
  | { kind: "owner" }
  /** Employee profile: the owner, the employee themself, or anyone with the permission (the API adds the store check). */
  | { kind: "selfOrPermission"; permission: Permission };

export const PAGE_ACCESS = {
  "/": { kind: "permission", permission: "dashboard.view" },
  "/leads": { kind: "permission", permission: "leads.view" },
  "/customers": { kind: "permission", permission: "customers.view" },
  "/orders": { kind: "permission", permission: "orders.view" },
  "/production": { kind: "permission", permission: "production.view" },
  "/inventory": { kind: "permission", permission: "inventory.view" },
  "/purchases": { kind: "permission", permission: "purchases.view" },
  "/reports": { kind: "permission", permission: "reports.view" },
  "/incentives": { kind: "permission", permission: "incentives.view" },
  "/whatsapp": { kind: "permission", permission: "whatsapp.view" },
  "/assistant": { kind: "permission", permission: "reports.view" },
  "/vendors": { kind: "permission", permission: "vendors.view" },
  "/employees": { kind: "owner" },
  "/employees/[id]": { kind: "selfOrPermission", permission: "employees.view" },
  "/roles": { kind: "owner" },
  "/data-health": { kind: "owner" },
  "/audit-logs": { kind: "permission", permission: "audit.view" },
  // Personal profile and password live here, so every signed-in user needs it.
  // Business settings on the page are separately gated by settings.* in the API.
  "/settings": { kind: "authenticated" },
} as const satisfies Record<string, PageAccess>;

export type GuardedRoute = keyof typeof PAGE_ACCESS;

type Subject = { id: string; companyStatus: string; permissions: string[] };

export function canAccessPage(user: Subject, access: PageAccess, targetUserId?: string) {
  if (user.companyStatus === "OWNER") return true;
  switch (access.kind) {
    case "authenticated": return true;
    case "owner": return false;
    case "permission": return user.permissions.includes(access.permission);
    case "selfOrPermission": return targetUserId === user.id || user.permissions.includes(access.permission);
  }
}

/**
 * The guard that covers a concrete pathname (most specific match wins), used
 * by the client shell. Nested pages inherit their section's rule.
 */
export function routeForPath(pathname: string): GuardedRoute | null {
  if (pathname === "/") return "/";
  if (/^\/employees\/[^/]+\/?$/.test(pathname)) return "/employees/[id]";
  const match = (Object.keys(PAGE_ACCESS) as GuardedRoute[])
    .filter((route) => route !== "/" && !route.includes("["))
    .sort((a, b) => b.length - a.length)
    .find((route) => pathname === route || pathname.startsWith(`${route}/`));
  return match ?? null;
}

export function canAccessPath(user: Subject, pathname: string) {
  const route = routeForPath(pathname);
  // Unknown paths render Next.js's 404; there is nothing to protect.
  if (!route) return true;
  const target = route === "/employees/[id]" ? pathname.split("/")[2] : undefined;
  return canAccessPage(user, PAGE_ACCESS[route], target);
}
