import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { canAccessPage, canAccessPath, PAGE_ACCESS, routeForPath, type GuardedRoute } from "@/lib/page-access";

/*
 * Structural guarantees that keep new code secure by default:
 *  - every page sits under a layout that renders <PageGuard> with the right rule;
 *  - every API handler authenticates before doing anything else.
 */

function walk(dir: string, file: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return walk(full, file);
    return entry === file ? [full] : [];
  });
}

const APP = path.join(process.cwd(), "app", "(app)");
const urlFor = (dir: string) => "/" + path.relative(APP, dir).split(path.sep).filter((s) => s && !/^\(.*\)$/.test(s)).join("/");

test("every app page is a server component guarded by guardedPage() with the right rule", () => {
  const pages = walk(APP, "page.tsx");
  assert.ok(pages.length >= 20, "expected to discover the app pages");
  for (const page of pages) {
    const relative = path.relative(process.cwd(), page);
    const source = readFileSync(page, "utf8");
    assert.doesNotMatch(source, /^\s*["']use client["']/m, `${relative} must stay a server component so the guard runs on the server`);
    const match = source.match(/return\s+guardedPage\(\s*"([^"]+)"/);
    assert.ok(match, `${relative} must return guardedPage(...)`);
    const guard = match[1];
    assert.ok(guard in PAGE_ACCESS, `${relative}: ${guard} is not in PAGE_ACCESS`);
    // The server guard and the client shell must apply the same rule.
    const url = urlFor(path.dirname(page));
    assert.equal(routeForPath(url.replace(/\[(\w+)\]/g, "sample-id")), guard, `${url} guard mismatch`);
    if (guard === "/employees/[id]") assert.match(source, /targetUserId:\s*id/, `${relative} must pass the profile id`);
  }
  // Layouts would not protect pages (they render in parallel), so none may pretend to.
  for (const layout of walk(APP, "layout.tsx")) assert.doesNotMatch(readFileSync(layout, "utf8"), /PageGuard|guardedPage/, `${layout}: guard pages in page.tsx, not layouts`);
});

test("every API handler authenticates first (except the public auth/health endpoints)", () => {
  const PUBLIC = new Set(["auth/login", "auth/logout", "health", "auth/me"]);
  const AUTH_CALL = /\b(requireUser|requireOwner|requireAnyPermission|getRequestUser)\s*\(/;
  const root = path.join(process.cwd(), "app", "api");
  for (const file of walk(root, "route.ts")) {
    const route = path.relative(root, path.dirname(file)).split(path.sep).join("/");
    if (PUBLIC.has(route)) continue;
    const source = readFileSync(file, "utf8");
    const handlers = [...source.matchAll(/export\s+async\s+function\s+(GET|POST|PATCH|PUT|DELETE)\s*\(/g)];
    assert.ok(handlers.length > 0, `${route} exports no handlers`);
    for (const handler of handlers) {
      // Skip the (possibly multi-line) parameter list, then read the first statement of the body.
      let i = handler.index! + handler[0].length;
      for (let depth = 1; depth > 0 && i < source.length; i += 1) {
        if (source[i] === "(") depth += 1;
        else if (source[i] === ")") depth -= 1;
      }
      const bodyStart = source.indexOf("{", i) + 1;
      const firstStatement = source.slice(bodyStart).split("\n").find((line) => line.trim() && !line.trim().startsWith("//")) ?? "";
      assert.match(firstStatement, AUTH_CALL, `${handler[1]} /api/${route} must call requireUser/requireOwner/requireAnyPermission first`);
    }
  }
});

const owner = { id: "o", companyStatus: "OWNER", permissions: [] };
const stylist = { id: "s", companyStatus: "EMPLOYEE", permissions: ["dashboard.view", "orders.view"] };

test("page rules: owners everywhere, others by permission, owner-only stays owner-only", () => {
  for (const route of Object.keys(PAGE_ACCESS) as GuardedRoute[]) assert.equal(canAccessPage(owner, PAGE_ACCESS[route], "x"), true, route);
  assert.equal(canAccessPath(stylist, "/orders"), true);
  assert.equal(canAccessPath(stylist, "/orders/abc/dyer-slip"), true);
  assert.equal(canAccessPath(stylist, "/inventory"), false);
  assert.equal(canAccessPath(stylist, "/employees"), false);
  assert.equal(canAccessPath(stylist, "/roles"), false);
  assert.equal(canAccessPath(stylist, "/data-health"), false);
  assert.equal(canAccessPath({ ...stylist, permissions: [...stylist.permissions, "employees.view", "roles.view", "audit.view"] }, "/employees"), false, "employees list is owner-only even with employees.view");
});

test("employee profile: self, owner, or employees.view", () => {
  assert.equal(canAccessPath(stylist, "/employees/s"), true);
  assert.equal(canAccessPath(stylist, "/employees/someone-else"), false);
  assert.equal(canAccessPath({ ...stylist, permissions: ["employees.view"] }, "/employees/someone-else"), true);
});

test("every signed-in user can reach their own profile and password settings", () => {
  assert.equal(canAccessPath({ id: "q", companyStatus: "EMPLOYEE", permissions: [] }, "/settings"), true);
});

test("prefix matching does not leak across similarly named sections", () => {
  assert.equal(routeForPath("/ordersXYZ"), null);
  assert.equal(routeForPath("/production/command-center"), "/production");
  assert.equal(routeForPath("/employees/abc"), "/employees/[id]");
  assert.equal(routeForPath("/employees"), "/employees");
});
