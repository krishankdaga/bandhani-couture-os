import assert from "node:assert/strict";
import test from "node:test";
import { SignJWT } from "jose";
import { csvCell } from "@/lib/csv";
import { isRateLimited, recordFailure, resetRateLimit } from "@/lib/rate-limit";
import { auditScope, ownStoreViolation } from "@/lib/scope";
import { sessionSecret, signSessionToken, verifySessionToken } from "@/lib/session-token";
import { httpUrl } from "@/lib/validation";

const SECRET = "test-secret-that-is-definitely-longer-than-32-chars";

function withEnv(vars: Record<string, string | undefined>, fn: () => Promise<void> | void) {
  const saved = Object.fromEntries(Object.keys(vars).map((key) => [key, process.env[key]]));
  Object.assign(process.env, vars);
  for (const [key, value] of Object.entries(vars)) if (value === undefined) delete process.env[key];
  return Promise.resolve(fn()).finally(() => {
    for (const [key, value] of Object.entries(saved)) value === undefined ? delete process.env[key] : (process.env[key] = value);
  });
}

test("session tokens round-trip and carry only the session and user id", () =>
  withEnv({ AUTH_SECRET: SECRET }, async () => {
    const token = await signSessionToken({ sid: "session-1", sub: "user-1" });
    assert.deepEqual(await verifySessionToken(token), { sid: "session-1", sub: "user-1" });
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    assert.deepEqual(Object.keys(payload).sort(), ["exp", "iat", "sid", "sub"]);
  }));

test("tampered, unsigned, foreign-key and garbage tokens are rejected", () =>
  withEnv({ AUTH_SECRET: SECRET }, async () => {
    const token = await signSessionToken({ sid: "s", sub: "u" });
    const [header, , signature] = token.split(".");
    const forgedPayload = Buffer.from(JSON.stringify({ sid: "s", sub: "owner", exp: 9999999999 })).toString("base64url");
    assert.equal(await verifySessionToken(`${header}.${forgedPayload}.${signature}`), null);
    const none = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${forgedPayload}.`;
    assert.equal(await verifySessionToken(none), null);
    const otherKey = await new SignJWT({ sid: "s" }).setProtectedHeader({ alg: "HS256" }).setSubject("u").setExpirationTime("1h").sign(new TextEncoder().encode("development-only-secret-change-me"));
    assert.equal(await verifySessionToken(otherKey), null);
    const expired = await new SignJWT({ sid: "s" }).setProtectedHeader({ alg: "HS256" }).setSubject("u").setExpirationTime(Math.floor(Date.now() / 1000) - 10).sign(new TextEncoder().encode(SECRET));
    assert.equal(await verifySessionToken(expired), null);
    assert.equal(await verifySessionToken("garbage"), null);
    assert.equal(await verifySessionToken(undefined), null);
  }));

test("there is no fallback secret, and production demands a strong one", () =>
  withEnv({ AUTH_SECRET: undefined }, async () => {
    assert.throws(() => sessionSecret(), /AUTH_SECRET is not set/);
    await withEnv({ AUTH_SECRET: "short", NODE_ENV: "production" }, () => {
      assert.throws(() => sessionSecret(), /at least 32/);
    });
  }));

test("CSV export neutralises spreadsheet formulas but keeps numbers", () => {
  assert.equal(csvCell('=HYPERLINK("http://x","y")'), `"'=HYPERLINK(""http://x"",""y"")"`);
  assert.equal(csvCell("+cmd|' /C calc'!A0"), "'+cmd|' /C calc'!A0");
  assert.equal(csvCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(csvCell("-2+3"), "'-2+3");
  assert.equal(csvCell("-120.50"), "-120.50");
  assert.equal(csvCell(-5), "-5");
  assert.equal(csvCell("Silk saree"), "Silk saree");
});

test("failed attempts are throttled per key and reset on success", () => {
  const key = `test:${Date.now()}`;
  for (let i = 0; i < 3; i += 1) recordFailure(key, 60_000);
  assert.equal(isRateLimited(key, 3).limited, true);
  assert.equal(isRateLimited(key, 4).limited, false);
  resetRateLimit(key);
  assert.equal(isRateLimited(key, 3).limited, false);
});

test("store-pinned users cannot write to another store; owners can", () => {
  const manager = { companyStatus: "MANAGER" as const, storeId: "amd" };
  assert.equal(ownStoreViolation(manager, "amd"), null);
  assert.equal(ownStoreViolation(manager, undefined), null);
  assert.equal(ownStoreViolation(manager, "ccu")?.status, 403);
  assert.equal(ownStoreViolation({ companyStatus: "OWNER" as const, storeId: "amd" }, "ccu"), null);
  assert.equal(ownStoreViolation({ companyStatus: "EMPLOYEE" as const, storeId: null }, "ccu"), null, "company-wide staff are not pinned");
});

test("audit log scope hides company-level records from non-owners", () => {
  assert.deepEqual(auditScope({ id: "o", companyStatus: "OWNER", storeId: "amd" }), {});
  const scoped = auditScope({ id: "m", companyStatus: "MANAGER", storeId: "amd" }) as { entity: { notIn: string[] }; user: unknown };
  assert.ok(scoped.entity.notIn.includes("Employee") && scoped.entity.notIn.includes("CompanyRole"));
  assert.deepEqual(scoped.user, { is: { storeId: "amd", companyStatus: { not: "OWNER" } } });
});

test("only http(s) URLs are accepted for links", () => {
  assert.equal(httpUrl.safeParse("https://example.com/a.jpg").success, true);
  assert.equal(httpUrl.safeParse("javascript:alert(1)").success, false);
  assert.equal(httpUrl.safeParse("data:text/html,<script>").success, false);
  assert.equal(httpUrl.safeParse("file:///etc/passwd").success, false);
});
