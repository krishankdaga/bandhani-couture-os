# Security audit — December 2026

Scope: authentication, sessions, every page (23) and every API handler (89 route/method pairs), store isolation, input handling, headers and dependencies. Each finding was confirmed by an attack against a running server before it was fixed, then re-tested.

## How it was tested

`scripts/security-probe.ts` (`npm run test:security`) logs in as all ten seeded roles and attacks a running server:

- every page and API route without a session (routes are discovered from the file system, so new ones are covered automatically);
- forged tokens: garbage, `alg: none`, an edited payload, and a token signed with the old hard-coded fallback secret;
- a role × page matrix (server-rendered HTML) and a role × API matrix (every route and method against every role);
- cross-store attacks: Ahmedabad staff against Kolkata leads, orders, stages, stock and purchases;
- privilege abuse, session replay after logout or a password change, brute-force login, CSRF, security headers and CSV formula injection.

| Run | Checks | Failed |
| --- | --- | --- |
| Before fixes (dev server) | 1,352 | 167 |
| After fixes (dev server) | 1,458 | 0 |
| After fixes (production build, `next start`) | 1,352 | 0 |

Playwright (`npm run test:e2e`) passes 18/18 on both the dev server and the production build, with no Content-Security-Policy violations.

## Findings and fixes

### Critical / high

| # | Finding | Fix |
| --- | --- | --- |
| 1 | Next.js 15.5.19 had published critical advisories (unauthenticated RCE in image optimisation, SSRF, server-action DoS, cache poisoning). Zod 3 had a memory-exhaustion advisory. | Next.js → 15.5.29 (latest 15.5 patch), Zod → 4.6.7, PostCSS inside Next pinned to the patched 8.5.35. |
| 2 | Signing secret fell back to a hard-coded string when `AUTH_SECRET` was unset, so anyone could mint an owner session. | `lib/session-token.ts`: no fallback; production refuses to start with a missing or short (< 32 character) secret; algorithm pinned to HS256. |
| 3 | Sessions could not be revoked: after logout, a password change or a reset, a copied cookie stayed valid for 12 hours. | New `Session` table. The token carries only a session id, and the row is checked on every request. Logout revokes that device. A password change revokes all other devices. An owner reset, deactivation, or a change of email or company status revokes all of them. |
| 4 | A store manager whose legacy role was `PARTNER` could list every store's leads and orders. | Lead and order lists use `storeScope()` (company status), not the legacy role. |
| 5 | Cross-store writes by ID: edit or convert another store's lead, edit another store's production stage, request a pardon on it. | Lookups are scoped by store, so other stores' records return 404. |
| 6 | Store-pinned staff could create leads and orders in another store, and move inventory or customers to another store. | `ownStoreViolation()` → 403. Only the owner can reassign a record's store. |
| 7 | Incentives: an employee holding `incentives.approve` could approve, and even pay, their own incentive, and `approve` alone could mark an incentive paid. | No self-approval, payment or deletion. Approving needs `incentives.approve`. Paying needs `incentives.pay` and an already approved incentive. Only the owner can reopen a paid incentive. Records are scoped to the caller's store. |
| 8 | No brute-force protection on login, and unknown emails answered faster than wrong passwords. | 10 failures per account / 50 per address per 15 minutes → 429. A dummy bcrypt comparison equalises timing. The current-password check on password change is also throttled. |
| 9 | Page access was enforced only in the browser. The server rendered and sent every page to every signed-in user, and the client shell hid it. | Each `page.tsx` is now a server guard (`guardedPage`). A denied user receives only Access Denied; the probe confirms the page component is not referenced at all. |

### Medium

| # | Finding | Fix |
| --- | --- | --- |
| 10 | No CSRF protection beyond SameSite=Lax. | Middleware refuses non-GET API calls whose `Origin` (or `Sec-Fetch-Site`) is not this site. |
| 11 | No security headers (clickjacking, MIME sniffing, CSP). `X-Powered-By` disclosed. | Nonce-based CSP with `strict-dynamic` (no `unsafe-eval` in production), `frame-ancestors 'none'`, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, HSTS. |
| 12 | Middleware only checked that a cookie *existed*; any value passed. | Middleware verifies the token signature and expiry. All APIs are deny-by-default (401) apart from login, logout and health. |
| 13 | The audit log and dashboard activity showed store managers company-level entries (employee, role and incentive changes, other stores' activity). | `auditScope()`: non-owners see only actions by non-owner staff of their own store, excluding company-level entities. |
| 14 | The dashboard sent order values and customer names to roles without `orders.view` (e.g. QC). `/api/orders` sent order values to production-only roles. | Widgets are gated by module permission; order values are removed for production-only roles. |
| 15 | Order material picker listed, and allocation accepted, other stores' stock. Receiving a purchase could add stock to another store's SKU. | Scoped to the caller's own store plus shared stock; receiving onto a foreign-store SKU → 409. |
| 16 | Store detail (revenue, staff) for any store, for anyone with `settings.view`. Reports summary incentive total company-wide. Staff directory (`/api/meta`) listed every store's staff. | Scoped to the caller's store. |
| 17 | CSV exports wrote user-entered text such as `=HYPERLINK(...)` verbatim (formula injection). | Cells starting with `= + - @` are prefixed with `'`; plain numbers are untouched. |
| 18 | Employees without `settings.view` could not reach their own password settings. | `/settings` is open to every signed-in user (business settings remain gated by `settings.*` in the API); the profile menu always links to it. |

### Low

- `referenceImages` accepted `javascript:`/`data:` URLs → only `http(s)` is accepted.
- Request bodies had no size limit → over 1 MB returns 413. Arrays in schemas are capped.
- Settings and WhatsApp template changes were not audited → they are now. Settings keys are validated.
- Logins and failed logins are now audited.
- The rate-limiter map could grow without bound → expired buckets are swept and capped.

## Kept by design (reviewed, not changed)

- Customers are shared across stores (deliberate: a customer may visit either boutique), so customer reads are not store-scoped.
- `orders.edit` lets a production manager change an order's value; this is a role decision for the owner (Roles & Access).
- Staff with no store assigned are company-wide and are not store-pinned.

## Remaining notes

- `npm audit` still reports `effect` and `deepmerge-ts` inside the Prisma 6 CLI's config loader. They run only when a developer runs a `prisma` command and never see request data; the fix requires Prisma 7.
- Rate limits are per server process (in memory). Use a shared store if the app is scaled to several instances.
- Production must be served over HTTPS (the session cookie is `Secure`).
