/**
 * Security probe: attacks a running Couture OS server the way a malicious user
 * would and reports every gap it finds. It covers:
 *   - unauthenticated access to every page and every API route (auto-discovered)
 *   - forged, tampered and "alg: none" session tokens
 *   - a role x page matrix and a role x API matrix (server-side, not just the UI)
 *   - cross-store access (IDOR) and mass-assignment of storeId
 *   - session revocation after logout, password change, reset and deactivation
 *   - brute-force login throttling, CSRF, security headers, CSV formula injection
 *
 * Usage (server must be running against the same database):
 *   APP_URL=http://localhost:3000 npx tsx scripts/security-probe.ts
 *
 * Fixtures are created through Prisma and removed again afterwards. Seeded demo
 * users (Password@123) must exist. Refuses to run against non-local URLs.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { SignJWT } from "jose";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.APP_URL || "http://localhost:3000";
const PASSWORD = "Password@123";
const host = new URL(BASE).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host) || process.env.NODE_ENV === "production") {
  console.error("security-probe only runs against a local development server.");
  process.exit(2);
}

const prisma = new PrismaClient();
type Result = { section: string; name: string; ok: boolean; detail?: string };
const results: Result[] = [];
let section = "";
function check(name: string, ok: boolean, detail?: string) {
  results.push({ section, name, ok, detail });
}

// ---------------------------------------------------------------- HTTP client
class Client {
  cookie = "";
  constructor(public label = "anon") {}
  async request(pathname: string, init: RequestInit & { json?: unknown } = {}) {
    const headers = new Headers(init.headers);
    if (this.cookie) headers.set("cookie", this.cookie);
    if (init.json !== undefined) {
      headers.set("content-type", "application/json");
      init.body = JSON.stringify(init.json);
    }
    // Browsers always send Origin on non-GET requests; mimic a same-origin browser.
    if (init.method && init.method !== "GET" && !headers.has("origin")) headers.set("origin", new URL(BASE).origin);
    const response = await fetch(BASE + pathname, { ...init, headers, redirect: "manual" });
    const setCookie = response.headers.getSetCookie?.() ?? [];
    for (const line of setCookie) {
      const [pair] = line.split(";");
      if (pair.startsWith("cbos_session=")) this.cookie = pair.endsWith("=") ? "" : pair;
    }
    return response;
  }
  async json(pathname: string, init: RequestInit & { json?: unknown } = {}) {
    const response = await this.request(pathname, init);
    const text = await response.text();
    let body: any = null;
    try { body = JSON.parse(text); } catch { body = text; }
    return { status: response.status, body, headers: response.headers };
  }
  async login(email: string, password = PASSWORD) {
    const result = await this.json("/api/auth/login", { method: "POST", json: { email, password } });
    if (result.status !== 200) throw new Error(`login failed for ${email}: ${result.status} ${JSON.stringify(result.body)}`);
    return this;
  }
}

// --------------------------------------------------------------- route tables
const ID = "probe-missing-id";
type Access = "public" | "auth" | "owner" | string; // string = permission (or a|b for any-of)

/** Every API route + method and the access it must require. Kept in sync with app/api by a check below. */
const API_ACCESS: Record<string, Access> = {
  "GET /api/health": "public",
  "POST /api/auth/login": "public",
  "POST /api/auth/logout": "public",
  "GET /api/auth/me": "auth",
  "POST /api/assistant/chat": "reports.view",
  "GET /api/assistant/config": "owner",
  "GET /api/audit-logs": "audit.view",
  "GET /api/customers": "customers.view",
  "POST /api/customers": "customers.create",
  "GET /api/customers/[id]": "customers.view",
  "PATCH /api/customers/[id]": "customers.edit",
  "POST /api/customers/[id]": "customers.edit",
  "GET /api/dashboard": "dashboard.view",
  "GET /api/data-health": "owner",
  "POST /api/delays/recalculate": "production.edit",
  "GET /api/employees": "owner",
  "POST /api/employees": "owner",
  "PATCH /api/employees/[id]": "owner",
  "PATCH /api/employees/[id]/incentive": "owner",
  "GET /api/employees/[id]/profile": "auth",
  "POST /api/employees/[id]/reset-password": "owner",
  "GET /api/export/customers": "customers.view",
  "GET /api/export/employee-performance": "reports.export",
  "GET /api/export/inventory": "inventory.view",
  "GET /api/export/purchases": "purchases.view",
  "GET /api/export/reports": "reports.export",
  "GET /api/incentives": "incentives.view",
  "PATCH /api/incentives/[id]": "incentives.approve|incentives.pay",
  "DELETE /api/incentives/[id]": "incentives.approve",
  "GET /api/inventory": "inventory.view",
  "POST /api/inventory": "inventory.create",
  "PATCH /api/inventory/[id]": "inventory.edit",
  "DELETE /api/inventory/[id]": "inventory.delete",
  "POST /api/inventory/[id]/movement": "inventory.movement",
  "GET /api/inventory/recommendations": "inventory.view",
  "GET /api/leads": "leads.view",
  "POST /api/leads": "leads.create",
  "PATCH /api/leads/[id]": "leads.edit",
  "POST /api/leads/[id]/convert": "leads.convert",
  "GET /api/meta": "leads.view|customers.view|orders.view|production.view",
  "GET /api/notifications": "auth",
  "POST /api/notifications/read": "auth",
  "POST /api/notifications/read-all": "auth",
  "GET /api/orders": "orders.view|production.view",
  "POST /api/orders": "orders.create",
  "GET /api/orders/[id]": "orders.view",
  "PATCH /api/orders/[id]": "orders.edit",
  "DELETE /api/orders/[id]": "owner",
  "GET /api/orders/[id]/dyer-slip": "orders.view",
  "GET /api/orders/[id]/materials": "orders.view",
  "POST /api/orders/[id]/materials": "orders.edit",
  "PATCH /api/orders/[id]/materials/[materialId]": "orders.edit",
  "DELETE /api/orders/[id]/materials/[materialId]": "orders.edit",
  "POST /api/orders/[id]/materials/[materialId]/consume": "production.edit",
  "GET /api/orders/[id]/payments": "orders.view",
  "POST /api/orders/[id]/payments": "orders.edit",
  "PATCH /api/orders/[id]/payments/[paymentId]": "orders.edit",
  "DELETE /api/orders/[id]/payments/[paymentId]": "orders.edit",
  "POST /api/orders/[id]/request-delete": "orders.edit",
  "POST /api/pardons": "production.edit",
  "PATCH /api/pardons/[id]": "owner",
  "GET /api/production/command-center": "production.view",
  "PATCH /api/profile": "auth",
  "POST /api/profile/password": "auth",
  "GET /api/purchases": "purchases.view",
  "POST /api/purchases": "purchases.create",
  "POST /api/purchases/[id]/receive": "purchases.receive",
  "GET /api/reports": "reports.view",
  "GET /api/reports/analytics": "reports.view",
  "GET /api/reports/employee-performance": "reports.view",
  "GET /api/reports/stores": "reports.view",
  "GET /api/roles": "owner",
  "POST /api/roles": "owner",
  "PATCH /api/roles/[id]": "owner",
  "GET /api/search": "auth",
  "GET /api/settings": "settings.view",
  "POST /api/settings": "settings.edit",
  "PATCH /api/stages/[id]": "production.edit",
  "GET /api/stores": "settings.view",
  "POST /api/stores": "owner",
  "GET /api/stores/[id]": "settings.view",
  "PATCH /api/stores/[id]": "owner",
  "GET /api/vendors": "vendors.view",
  "POST /api/vendors": "vendors.create",
  "GET /api/vendors/[id]": "vendors.view",
  "PATCH /api/vendors/[id]": "vendors.edit",
  "GET /api/whatsapp": "whatsapp.view",
  "POST /api/whatsapp": "whatsapp.edit",
};

/** Every page and who may open it. "self" = the employee profile page (owner, self, or employees.view). */
const PAGE_ACCESS: Record<string, Access | "self"> = {
  "/": "dashboard.view",
  "/leads": "leads.view",
  "/customers": "customers.view",
  "/customers/[id]": "customers.view",
  "/orders": "orders.view",
  "/orders/[id]": "orders.view",
  "/orders/[id]/dyer-slip": "orders.view",
  "/production": "production.view",
  "/production/command-center": "production.view",
  "/inventory": "inventory.view",
  "/purchases": "purchases.view",
  "/reports": "reports.view",
  "/incentives": "incentives.view",
  "/whatsapp": "whatsapp.view",
  "/assistant": "reports.view",
  "/vendors": "vendors.view",
  "/vendors/[id]": "vendors.view",
  "/employees": "owner",
  "/employees/[id]": "self",
  "/roles": "owner",
  "/data-health": "owner",
  "/audit-logs": "audit.view",
  "/settings": "auth",
};

function walk(dir: string, file: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return walk(full, file);
    return entry === file ? [full] : [];
  });
}

function discoverApiRoutes() {
  const root = path.join(process.cwd(), "app", "api");
  return walk(root, "route.ts").flatMap((file) => {
    const route = "/api/" + path.relative(root, path.dirname(file)).split(path.sep).join("/");
    const source = readFileSync(file, "utf8");
    const methods = [...source.matchAll(/export\s+async\s+function\s+(GET|POST|PATCH|PUT|DELETE)\b/g)].map((m) => m[1]);
    return methods.map((method) => `${method} ${route}`);
  });
}

function discoverPages() {
  const root = path.join(process.cwd(), "app", "(app)");
  return walk(root, "page.tsx").map((file) => {
    const segments = path.relative(root, path.dirname(file)).split(path.sep).filter((s) => s && !/^\(.*\)$/.test(s));
    return "/" + segments.join("/");
  });
}

const fill = (route: string, ids: Record<string, string> = {}) => route.replace(/\[(\w+)\]/g, (_, key) => ids[key] ?? ID);

type Me = { id: string; companyStatus: string; permissions: string[]; storeId: string | null };
function allowed(me: Me, access: Access | "self", targetUserId?: string) {
  if (access === "public" || access === "auth") return true;
  if (me.companyStatus === "OWNER") return true;
  if (access === "owner") return false;
  if (access === "self") return targetUserId === me.id || me.permissions.includes("employees.view");
  return access.split("|").some((permission) => me.permissions.includes(permission));
}

// -------------------------------------------------------------------- probes
async function main() {
  const anon = new Client();
  const health = await anon.json("/api/health");
  if (health.status !== 200) throw new Error(`Server not healthy at ${BASE}: ${health.status}`);

  const emails = ["owner", "manager", "partner", "production", "accounts", "employee", "inventory", "purchase", "qc", "stylist"];
  const users: Record<string, Client> = {};
  const me: Record<string, Me> = {};
  for (const name of emails) {
    users[name] = await new Client(name).login(`${name}@cbos.local`);
    me[name] = (await users[name].json("/api/auth/me")).body.user;
  }
  const owner = users.owner;
  const amd = await prisma.store.findFirstOrThrow({ where: { code: "AMD-HQ" } });
  const ccu = await prisma.store.findFirstOrThrow({ where: { code: "CCU-001" } });

  // ---- Fixtures in the *other* store (Kolkata) for cross-store attacks.
  const tag = `probe-${Date.now()}`;
  const stylist = await prisma.user.findFirstOrThrow({ where: { email: "stylist@cbos.local" } });
  const ccuLead = await prisma.lead.create({ data: { name: `${tag} lead`, phone: `9${String(Date.now()).slice(-9)}`, source: "WALK_IN", storeId: ccu.id, notes: "original" } });
  const ccuCustomer = await prisma.customer.create({ data: { name: `=HYPERLINK("http://evil.example","${tag}")`, phone: `8${String(Date.now()).slice(-9)}`, storeId: ccu.id } });
  const amdCustomer = await prisma.customer.create({ data: { name: `${tag} amd customer`, phone: `7${String(Date.now()).slice(-9)}`, storeId: amd.id } });
  const future = new Date(Date.now() + 30 * 86400_000);
  const ccuOrder = await prisma.order.create({
    data: {
      orderNumber: `${tag}-CCU`, customerId: ccuCustomer.id, stylistId: stylist.id, storeId: ccu.id, orderValue: 250000, measurements: {}, deliveryDate: future, status: "IN_PRODUCTION",
      stages: { create: [{ type: "STITCHING", sequence: 1, dueDate: new Date(Date.now() - 86400_000), status: "IN_PROGRESS", delayState: "RED", hasEverBeenRed: true }] },
    },
    include: { stages: true },
  });
  const amdOrder = await prisma.order.create({
    data: { orderNumber: `${tag}-AMD`, customerId: amdCustomer.id, stylistId: stylist.id, storeId: amd.id, orderValue: 1000, measurements: {}, deliveryDate: future, status: "IN_PRODUCTION" },
  });
  const ccuItem = await prisma.inventoryItem.create({ data: { sku: `${tag}-CCU`, name: `${tag} ccu silk`, category: "FABRIC", storeId: ccu.id, quantity: 50, unit: "m" } });
  const amdItem = await prisma.inventoryItem.create({ data: { sku: `${tag}-AMD`, name: `${tag} amd silk`, category: "FABRIC", storeId: amd.id, quantity: 50, unit: "m" } });
  const amdPurchase = await prisma.purchase.create({
    data: { purchaseNo: `${tag}-PO`, vendorName: "Probe Vendor", storeId: amd.id, status: "ORDERED", totalAmount: 10, lines: { create: [{ itemName: "Probe thread", quantity: 10, unit: "m", rate: 1, amount: 10 }] } },
    include: { lines: true },
  });
  const employeeUser = await prisma.user.findFirstOrThrow({ where: { email: "employee@cbos.local" } });
  const managerUser = await prisma.user.findFirstOrThrow({ where: { email: "manager@cbos.local" } });
  const selfIncentive = await prisma.incentive.create({ data: { userId: employeeUser.id, orderValue: 1000, amount: 500, status: "PENDING" } });
  const ccuAuditMarker = await prisma.auditLog.create({ data: { userId: null, action: "PROBE", entity: "CompanyRole", entityId: tag, newValue: { secret: tag } } });
  const grantedOverrides = await prisma.$transaction([
    prisma.userPermissionOverride.create({ data: { userId: employeeUser.id, permission: "incentives.view", granted: true } }),
    prisma.userPermissionOverride.create({ data: { userId: employeeUser.id, permission: "incentives.approve", granted: true } }),
    prisma.userPermissionOverride.create({ data: { userId: managerUser.id, permission: "settings.view", granted: true } }),
  ]);
  me.employee = (await users.employee.json("/api/auth/me")).body.user;
  me.manager = (await users.manager.json("/api/auth/me")).body.user;

  try {
    // ======================================================== 1. route coverage
    section = "Route coverage";
    const discovered = discoverApiRoutes();
    for (const key of discovered) check(`API ${key} has a declared access rule in the probe`, key in API_ACCESS);
    for (const key of Object.keys(API_ACCESS)) check(`API ${key} still exists`, discovered.includes(key));
    const pages = discoverPages();
    for (const page of pages) check(`page ${page} has a declared access rule in the probe`, page in PAGE_ACCESS);

    // ======================================================== 2. unauthenticated
    section = "Unauthenticated access";
    for (const page of pages) {
      const response = await anon.request(fill(page));
      const location = response.headers.get("location") ?? "";
      check(`GET ${page} without a session redirects to /login`, [302, 303, 307, 308].includes(response.status) && location.includes("/login"), `${response.status} -> ${location}`);
    }
    for (const key of discovered) {
      const [method, route] = key.split(" ");
      if (API_ACCESS[key] === "public") continue;
      const response = await anon.json(fill(route) + (route === "/api/search" ? "?q=ab" : ""), { method, json: method === "GET" ? undefined : {} });
      check(`${key} without a session returns 401`, response.status === 401, `got ${response.status}`);
    }

    // ======================================================== 3. forged tokens
    section = "Forged / tampered session tokens";
    const ownerId = me.owner.id;
    const forgeries: Record<string, string> = {
      garbage: "not-a-jwt",
      "signed with the old hardcoded fallback secret": await new SignJWT({ id: ownerId, sub: ownerId, sid: "x", companyStatus: "OWNER", permissions: ["*"] }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode("development-only-secret-change-me")),
      "alg none": `${Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify({ id: ownerId, sub: ownerId, exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.`,
      "real token with edited payload": (() => {
        const [h, , s] = owner.cookie.replace("cbos_session=", "").split(".");
        const p = Buffer.from(JSON.stringify({ id: ownerId, sub: ownerId, sid: "forged", companyStatus: "OWNER", exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
        return `${h}.${p}.${s}`;
      })(),
    };
    for (const [label, token] of Object.entries(forgeries)) {
      const attacker = new Client("forger");
      attacker.cookie = `cbos_session=${token}`;
      const api = await attacker.json("/api/employees");
      check(`forged token (${label}) is rejected by the API`, api.status === 401, `got ${api.status}`);
      const page = await attacker.request("/employees");
      const body = page.status === 200 ? await page.text() : "";
      check(`forged token (${label}) cannot open an owner page`, page.status !== 200 || !body.includes("Employees") || body.includes("Access denied"), `got ${page.status}`);
    }

    // ======================================================== 4. role x page matrix
    section = "Page access per role (server-rendered)";
    const pageIds = { id: amdOrder.id };
    const devBuild = (await owner.request("/settings").then((r) => r.text())).includes("app/(app)/settings/view.tsx");
    for (const name of emails) {
      for (const page of pages) {
        const access = PAGE_ACCESS[page];
        if (!access) continue;
        const target = page === "/employees/[id]" ? (name === "qc" ? me.owner.id : me[name].id) : undefined;
        const url = fill(page, page === "/employees/[id]" ? { id: target! } : page.startsWith("/customers") ? { id: amdCustomer.id } : pageIds);
        const response = await users[name].request(url);
        const html = await response.text();
        const denied = html.includes("Access denied");
        const should = allowed(me[name], access, target);
        check(`${name} ${should ? "can" : "cannot"} open ${page}`, should ? response.status === 200 && !denied : denied || response.status === 403 || response.status === 404, `${response.status} denied=${denied}`);
        // The page component itself must not be rendered or referenced when access
        // is denied (a layout-level check would still send it). Development builds
        // name modules by path, so the reference is visible in the RSC payload.
        // (Route entry chunks under /_next/static are public files and not a leak.)
        const view = `app/(app)${page === "/" ? "" : page}/view.tsx`;
        if (!should) check(`${name} denied ${page}: page component is not sent`, !html.includes(view), `${view} referenced in denied response`);
        else if (devBuild) check(`${name} allowed ${page}: page component is sent`, html.includes(view), `${view} missing`);
      }
    }

    // ======================================================== 5. role x API matrix
    section = "API access per role";
    for (const name of emails) {
      for (const [key, access] of Object.entries(API_ACCESS)) {
        if (access === "public" || access === "auth") continue;
        const [method, route] = key.split(" ");
        const should = allowed(me[name], access);
        if (should && method !== "GET") continue; // never mutate with a permitted role here
        const response = await users[name].json(fill(route), { method, json: method === "GET" ? undefined : {} });
        if (should) check(`${name} may ${key}`, response.status !== 401 && response.status !== 403, `got ${response.status}`);
        else check(`${name} is blocked from ${key}`, response.status === 403, `got ${response.status}`);
      }
    }

    // ======================================================== 6. cross-store / IDOR
    section = "Cross-store isolation (Ahmedabad staff vs Kolkata data)";
    const partnerLeads = await users.partner.json("/api/leads");
    check("store manager with legacy PARTNER role cannot list another store's leads", !JSON.stringify(partnerLeads.body).includes(ccuLead.id));
    const partnerOrders = await users.partner.json("/api/orders");
    check("store manager with legacy PARTNER role cannot list another store's orders", !JSON.stringify(partnerOrders.body).includes(ccuOrder.id));
    const leadPatch = await users.manager.json(`/api/leads/${ccuLead.id}`, { method: "PATCH", json: { notes: "tampered" } });
    const leadAfter = await prisma.lead.findUniqueOrThrow({ where: { id: ccuLead.id } });
    check("manager cannot edit another store's lead", leadPatch.status === 404 && leadAfter.notes === "original", `status ${leadPatch.status}, notes=${leadAfter.notes}`);
    const convert = await users.manager.json(`/api/leads/${ccuLead.id}/convert`, { method: "POST", json: {} });
    check("manager cannot convert another store's lead", convert.status === 404, `got ${convert.status}`);
    const stagePatch = await users.production.json(`/api/stages/${ccuOrder.stages[0].id}`, { method: "PATCH", json: { remarks: "tampered" } });
    const stageAfter = await prisma.productionStage.findUniqueOrThrow({ where: { id: ccuOrder.stages[0].id } });
    check("production manager cannot edit another store's production stage", stagePatch.status === 404 && stageAfter.remarks !== "tampered", `status ${stagePatch.status}`);
    const pardon = await users.production.json("/api/pardons", { method: "POST", json: { stageId: ccuOrder.stages[0].id, reason: "cross-store pardon attempt" } });
    check("production manager cannot request a pardon on another store's stage", pardon.status === 404 || pardon.status === 400, `got ${pardon.status}`);
    check("manager cannot read another store's order", (await users.manager.json(`/api/orders/${ccuOrder.id}`)).status === 404);
    const leadCreate = await users.manager.json("/api/leads", { method: "POST", json: { name: `${tag} injected`, phone: "9000000001", source: "WALK_IN", storeId: ccu.id } });
    const injectedLead = leadCreate.body?.lead?.id ? await prisma.lead.findUnique({ where: { id: leadCreate.body.lead.id } }) : null;
    check("manager cannot create a lead in another store", leadCreate.status === 403 || injectedLead?.storeId === amd.id, `status ${leadCreate.status}, store=${injectedLead?.storeId}`);
    const orderCreate = await users.manager.json("/api/orders", { method: "POST", json: { customerId: amdCustomer.id, stylistId: stylist.id, storeId: ccu.id, orderValue: 10, measurements: {}, deliveryDate: future.toISOString().slice(0, 10) } });
    const injectedOrder = orderCreate.body?.order?.id ? await prisma.order.findUnique({ where: { id: orderCreate.body.order.id } }) : null;
    check("manager cannot create an order in another store", orderCreate.status === 403 || injectedOrder?.storeId === amd.id, `status ${orderCreate.status}, store=${injectedOrder?.storeId}`);
    await users.manager.json(`/api/inventory/${amdItem.id}`, { method: "PATCH", json: { storeId: ccu.id } });
    check("manager cannot move inventory to another store", (await prisma.inventoryItem.findUniqueOrThrow({ where: { id: amdItem.id } })).storeId === amd.id);
    await users.manager.json(`/api/customers/${amdCustomer.id}`, { method: "PATCH", json: { storeId: ccu.id } });
    check("manager cannot move a customer to another store", (await prisma.customer.findUniqueOrThrow({ where: { id: amdCustomer.id } })).storeId === amd.id);
    const materials = await users.manager.json(`/api/orders/${amdOrder.id}/materials`);
    check("order material picker does not list another store's stock", !JSON.stringify(materials.body).includes(ccuItem.id));
    const allocate = await users.manager.json(`/api/orders/${amdOrder.id}/materials`, { method: "POST", json: { inventoryItemId: ccuItem.id, requiredQty: 1 } });
    check("manager cannot allocate another store's stock to an order", allocate.status === 404 || allocate.status === 403, `got ${allocate.status}`);
    const receive = await users.purchase.json(`/api/purchases/${amdPurchase.id}/receive`, { method: "POST", json: { lines: [{ purchaseLineId: amdPurchase.lines[0].id, sku: ccuItem.sku }] } });
    check("receiving a purchase cannot add stock to another store's SKU", receive.status >= 400 && Number((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: ccuItem.id } })).quantity) === 50, `got ${receive.status}`);
    const store = await users.manager.json(`/api/stores/${ccu.id}`);
    check("manager with settings.view cannot read another store's revenue", store.status === 404 || store.status === 403, `got ${store.status}`);
    const audit = await users.manager.json("/api/audit-logs");
    check("manager's audit log does not expose company-level / other-store entries", audit.status === 200 && !JSON.stringify(audit.body).includes(ccuAuditMarker.entityId), `status ${audit.status}`);
    const qcDash = await users.qc.json("/api/dashboard");
    check("QC (no orders.view) does not receive order values/customers on the dashboard", qcDash.status === 200 && (qcDash.body.highValueOrders?.length ?? 0) === 0 && (qcDash.body.deliveriesDue?.length ?? 0) === 0);
    const qcOrders = await users.qc.json("/api/orders");
    check("QC (production only) does not receive order values", qcOrders.status === 200 && !(qcOrders.body.orders ?? []).some((order: any) => order.orderValue !== undefined));

    // ======================================================== 7. privilege abuse
    section = "Privilege abuse";
    const selfApprove = await users.employee.json(`/api/incentives/${selfIncentive.id}`, { method: "PATCH", json: { status: "APPROVED" } });
    check("an employee cannot approve their own incentive", selfApprove.status === 403 && (await prisma.incentive.findUniqueOrThrow({ where: { id: selfIncentive.id } })).status === "PENDING", `got ${selfApprove.status}`);
    const selfPay = await users.employee.json(`/api/incentives/${selfIncentive.id}`, { method: "PATCH", json: { status: "PAID" } });
    check("incentives.approve alone cannot mark an incentive PAID", selfPay.status === 403, `got ${selfPay.status}`);
    const xss = await users.manager.json(`/api/orders/${amdOrder.id}`, { method: "PATCH", json: { referenceImages: ["javascript:alert(document.cookie)"] } });
    check("javascript: URLs are rejected as reference images", xss.status === 400, `got ${xss.status}`);
    const bigBody = await users.manager.json("/api/leads", { method: "POST", body: "x".repeat(2_000_000), headers: { "content-type": "application/json" } });
    check("oversized request bodies are rejected", bigBody.status === 413, `got ${bigBody.status}`);

    // ======================================================== 8. sessions
    section = "Session security";
    const loginResponse = await new Client().request("/api/auth/login", { method: "POST", json: { email: "qc@cbos.local", password: PASSWORD } });
    const cookieLine = loginResponse.headers.getSetCookie().find((line) => line.startsWith("cbos_session=")) ?? "";
    check("session cookie is HttpOnly", /;\s*httponly/i.test(cookieLine));
    check("session cookie is SameSite=Lax or Strict", /;\s*samesite=(lax|strict)/i.test(cookieLine));
    const tokenPayload = JSON.parse(Buffer.from(cookieLine.split("=")[1].split(";")[0].split(".")[1], "base64url").toString());
    check("session token does not carry permissions or profile data", !("permissions" in tokenPayload) && !("email" in tokenPayload), Object.keys(tokenPayload).join(","));

    const victimA = await new Client().login("stylist@cbos.local");
    const victimB = await new Client().login("stylist@cbos.local");
    const stolen = new Client(); stolen.cookie = victimB.cookie;
    await victimB.json("/api/auth/logout", { method: "POST", json: {} });
    check("a token is dead after logout (stolen copy cannot be replayed)", (await stolen.json("/api/auth/me")).status === 401);
    const victimC = await new Client().login("stylist@cbos.local");
    const change = await victimA.json("/api/profile/password", { method: "POST", json: { currentPassword: PASSWORD, newPassword: "NewPassword@456" } });
    check("password change succeeds", change.status === 200, `got ${change.status}`);
    check("password change keeps the current device signed in", (await victimA.json("/api/auth/me")).status === 200);
    check("password change signs out every other session", (await victimC.json("/api/auth/me")).status === 401);
    const resetVictim = await new Client().login("stylist@cbos.local", "NewPassword@456");
    const reset = await owner.json(`/api/employees/${stylist.id}/reset-password`, { method: "POST", json: { password: PASSWORD } });
    check("owner password reset signs the employee out everywhere", reset.status === 200 && (await resetVictim.json("/api/auth/me")).status === 401 && (await victimA.json("/api/auth/me")).status === 401);
    const deactVictim = await new Client().login("stylist@cbos.local");
    await prisma.user.update({ where: { id: stylist.id }, data: { active: false } });
    check("a deactivated employee is locked out immediately", (await deactVictim.json("/api/auth/me")).status === 401);
    await prisma.user.update({ where: { id: stylist.id }, data: { active: true } });

    // ======================================================== 9. brute force & enumeration
    section = "Login hardening";
    let throttled = false;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const response = await anon.json("/api/auth/login", { method: "POST", json: { email: `${tag}@nobody.local`, password: `wrong-${attempt}` } });
      if (response.status === 429) { throttled = true; break; }
    }
    check("repeated failed logins for one account are throttled (429)", throttled);
    const unknown = await anon.json("/api/auth/login", { method: "POST", json: { email: `${tag}-x@nobody.local`, password: "whatever1" } });
    const wrong = await anon.json("/api/auth/login", { method: "POST", json: { email: "inventory@cbos.local", password: "whatever1" } });
    check("unknown email and wrong password give the same answer (no user enumeration)", unknown.status === wrong.status && JSON.stringify(unknown.body) === JSON.stringify(wrong.body));

    // ======================================================== 10. CSRF
    section = "CSRF";
    const csrf = await users.manager.json("/api/profile", { method: "PATCH", json: { name: "CSRF Victim" }, headers: { origin: "https://evil.example" } });
    check("state-changing request from a foreign Origin is refused", csrf.status === 403, `got ${csrf.status}`);
    const csrfSite = await users.manager.json("/api/profile", { method: "PATCH", json: { name: "CSRF Victim" }, headers: { origin: "", "sec-fetch-site": "cross-site" } });
    check("state-changing request marked Sec-Fetch-Site: cross-site is refused", csrfSite.status === 403, `got ${csrfSite.status}`);

    // ======================================================== 11. headers
    section = "Security headers";
    const page = await owner.request("/");
    const headers = page.headers;
    check("X-Frame-Options or frame-ancestors blocks clickjacking", headers.get("x-frame-options") === "DENY" || /frame-ancestors 'none'/.test(headers.get("content-security-policy") ?? ""));
    check("Content-Security-Policy is set", Boolean(headers.get("content-security-policy")));
    check("X-Content-Type-Options: nosniff", headers.get("x-content-type-options") === "nosniff");
    check("Referrer-Policy is set", Boolean(headers.get("referrer-policy")));
    check("X-Powered-By is not disclosed", !headers.get("x-powered-by"));
    const apiHeaders = (await owner.request("/api/dashboard")).headers;
    check("authenticated API responses are not cacheable", /no-store/.test(apiHeaders.get("cache-control") ?? ""));

    // ======================================================== 12. exports
    section = "CSV export";
    const csv = await (await owner.request("/api/export/customers")).text();
    const row = csv.split(/\r\n/).find((line) => line.includes(tag)) ?? "";
    check("CSV export neutralises spreadsheet formulas", row.length > 0 && !/(^|,)"?=/.test(row), row.slice(0, 80));
  } finally {
    // ------------------------------------------------------------- cleanup
    await prisma.user.update({ where: { id: stylist.id }, data: { active: true, passwordHash: await bcrypt.hash(PASSWORD, 12) } });
    await prisma.userPermissionOverride.deleteMany({ where: { id: { in: grantedOverrides.map((o) => o.id) } } });
    const probeOrders = await prisma.order.findMany({ where: { OR: [{ orderNumber: { startsWith: tag } }, { customerId: { in: [ccuCustomer.id, amdCustomer.id] } }] }, select: { id: true } });
    const orderIds = probeOrders.map((o) => o.id);
    await prisma.orderPayment.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.orderMaterial.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.delayPardon.deleteMany({ where: { OR: [{ orderId: { in: orderIds } }, { stage: { orderId: { in: orderIds } } }] } });
    await prisma.productionStage.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.incentive.deleteMany({ where: { id: selfIncentive.id } });
    await prisma.purchaseLine.deleteMany({ where: { purchaseId: amdPurchase.id } });
    await prisma.purchase.deleteMany({ where: { id: amdPurchase.id } });
    await prisma.stockMovement.deleteMany({ where: { inventoryItem: { sku: { startsWith: tag } } } });
    await prisma.inventoryItem.deleteMany({ where: { sku: { startsWith: tag } } });
    await prisma.customer.deleteMany({ where: { id: { in: [ccuCustomer.id, amdCustomer.id] } } });
    await prisma.lead.deleteMany({ where: { name: { startsWith: tag } } });
    await prisma.auditLog.deleteMany({ where: { id: ccuAuditMarker.id } });
    await prisma.user.update({ where: { id: managerUser.id }, data: { name: managerUser.name } });
  }

  // ------------------------------------------------------------------ report
  const failed = results.filter((r) => !r.ok);
  const bySection = new Map<string, Result[]>();
  for (const r of results) bySection.set(r.section, [...(bySection.get(r.section) ?? []), r]);
  for (const [name, rows] of bySection) {
    const bad = rows.filter((r) => !r.ok);
    console.log(`\n${bad.length ? "✗" : "✓"} ${name}: ${rows.length - bad.length}/${rows.length} passed`);
    for (const r of bad) console.log(`    FAIL  ${r.name}${r.detail ? `  (${r.detail})` : ""}`);
  }
  console.log(`\n${results.length - failed.length}/${results.length} checks passed, ${failed.length} failed.`);
  process.exitCode = failed.length ? 1 : 0;
}

main().catch((error) => { console.error(error); process.exitCode = 2; }).finally(() => prisma.$disconnect());
