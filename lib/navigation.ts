import type { Permission } from "@/lib/permissions";

export type NavGroup = "Workspace" | "Clients & orders" | "Operations" | "Business" | "Administration";

export const navGroupOrder: NavGroup[] = ["Workspace", "Clients & orders", "Operations", "Business", "Administration"];

export type NavigationItem = { label: string; href: string; permission: Permission; ownerOnly?: boolean; group: NavGroup };

export const navigationItems: NavigationItem[] = [
  { label: "Dashboard", href: "/", permission: "dashboard.view", group: "Workspace" },
  { label: "Leads", href: "/leads", permission: "leads.view", group: "Clients & orders" },
  { label: "Customers", href: "/customers", permission: "customers.view", group: "Clients & orders" },
  { label: "Orders", href: "/orders", permission: "orders.view", group: "Clients & orders" },
  { label: "Command center", href: "/production/command-center", permission: "production.view", group: "Operations" },
  { label: "Production", href: "/production", permission: "production.view", group: "Operations" },
  { label: "Inventory", href: "/inventory", permission: "inventory.view", group: "Operations" },
  { label: "Purchases", href: "/purchases", permission: "purchases.view", group: "Operations" },
  { label: "Reports", href: "/reports", permission: "reports.view", group: "Business" },
  { label: "Incentives", href: "/incentives", permission: "incentives.view", group: "Business" },
  { label: "WhatsApp automation", href: "/whatsapp", permission: "whatsapp.view", group: "Business" },
  { label: "Bandhani Assistant", href: "/assistant", permission: "reports.view", group: "Business" },
  { label: "Vendors", href: "/vendors", permission: "vendors.view", group: "Administration" },
  { label: "Employees", href: "/employees", permission: "employees.view", group: "Administration" },
  { label: "Roles & access", href: "/roles", permission: "roles.view", group: "Administration" },
  { label: "Data health", href: "/data-health", permission: "audit.view", ownerOnly: true, group: "Administration" },
  { label: "Audit logs", href: "/audit-logs", permission: "audit.view", group: "Administration" },
  { label: "Settings", href: "/settings", permission: "settings.view", group: "Administration" },
];

export function navigationForPermissions(permissions: string[], isOwner = false) {
  const allowed = new Set(permissions);
  return navigationItems.filter((item) => allowed.has(item.permission) && (!item.ownerOnly || isOwner));
}

/** Navigation grouped into labelled sections for the sidebar. Empty groups are omitted. */
export function groupedNavigation(permissions: string[], isOwner = false) {
  const items = navigationForPermissions(permissions, isOwner);
  return navGroupOrder
    .map((group) => ({ group, items: items.filter((item) => item.group === group) }))
    .filter((section) => section.items.length > 0);
}

export function navigationForRole(role: string) {
  const legacy: Record<string, string[]> = {
    OWNER: navigationItems.map((item) => item.permission),
    QC_TEAM: ["dashboard.view", "production.view"],
    INVENTORY_TEAM: ["dashboard.view", "inventory.view"],
    PURCHASE_TEAM: ["dashboard.view", "purchases.view"],
  };
  return navigationForPermissions(legacy[role] ?? ["dashboard.view"], role === "OWNER");
}

export function permissionForPath(pathname: string): Permission | null {
  const item = navigationItems.find((entry) => entry.href !== "/" && pathname.startsWith(entry.href));
  if (pathname === "/") return "dashboard.view";
  return item?.permission ?? null;
}

export function labelForPath(pathname: string) {
  const item = navigationItems.find((entry) => entry.href !== "/" && pathname.startsWith(entry.href));
  return pathname === "/" ? "Dashboard" : item?.label ?? "Couture OS";
}
