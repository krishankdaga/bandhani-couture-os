import { expect, test, type Page } from "@playwright/test";
import { FX, login } from "./helpers";

/** Collect Content-Security-Policy violations and uncaught errors on a page. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /Content Security Policy|Refused to (execute|load|apply)/i.test(message.text())) problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  return problems;
}

test.describe("Security in the browser", () => {
  test("the app runs under the Content-Security-Policy without violations", async ({ page }) => {
    const problems = watch(page);
    await login(page, FX.owner.email);
    for (const path of ["/orders", "/inventory", "/reports", "/settings", "/production/command-center"]) {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      await page.waitForLoadState("networkidle");
    }
    expect(problems).toEqual([]);
  });

  test("a signed-out session cannot be replayed", async ({ page, context, request }) => {
    await login(page, FX.employee.email);
    const cookie = (await context.cookies()).find((c) => c.name === "cbos_session");
    expect(cookie, "session cookie").toBeTruthy();
    expect(cookie!.httpOnly).toBe(true);
    await page.getByRole("button", { expanded: false }).filter({ hasText: /employee/i }).first().click().catch(() => {});
    await page.request.post("/api/auth/logout");
    const replay = await request.get("/api/auth/me", { headers: { cookie: `cbos_session=${cookie!.value}` } });
    expect(replay.status()).toBe(401);
  });

  test("an employee is shown Access Denied for owner-only pages, rendered by the server", async ({ page }) => {
    await login(page, FX.employee.email);
    for (const path of ["/employees", "/roles", "/data-health"]) {
      const response = await page.goto(path);
      expect(await response!.text()).toContain("Access denied");
      await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
    }
  });

  test("every signed-in user can open their own profile & password settings", async ({ page }) => {
    await login(page, FX.employee.email);
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Access denied" })).toHaveCount(0);
    await expect(page.getByText(/password/i).first()).toBeVisible();
  });
});
