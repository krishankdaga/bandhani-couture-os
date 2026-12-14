# Bandhani / Siddhartha Daga

**Couture OS** is the internal ERP for Bandhani / Siddhartha Daga.

Internal ERP for couture CRM, orders, production, inventory, purchases, pricing, reports, incentives, WhatsApp workflows, employees, and role-based access.

## Running the website (step by step)

### Quick commands

Three commands do everything:

| Command | When | What it does |
| --- | --- | --- |
| `npm run setup` | The first time, and after pulling new code | Installs packages, starts the database, creates the database and `.env` (with a strong `AUTH_SECRET`) if they are missing, updates the tables, and loads the demo data into an empty database. Safe to run again: it never resets your data, and it changes `.env` only to replace a missing or weak `AUTH_SECRET`. |
| `npm run up` | Every time you want to use the site | Starts the database and the website at <http://localhost:3000>. Press **Ctrl+C** to stop the website. |
| `npm run down` | When you're finished | Stops the website and the database. |

Then sign in as `owner@cbos.local` with password `Password@123` (all accounts are listed under [Demo users](#demo-users)).

The sections below do the same steps by hand.

### What you need

- A Mac with [Homebrew](https://brew.sh). Other systems work too; install the same tools their own way.
- Node.js 20 or newer. Check with `node -v`.
- PostgreSQL 15: `brew install postgresql@15`.

### First time only

1. **Get the code and install its packages.**

   ```bash
   git clone https://github.com/krishankdaga/bandhani-couture-os.git
   cd bandhani-couture-os
   npm install
   ```

2. **Start the database.**

   ```bash
   pg_ctl -D "$(brew --prefix)/var/postgresql@15" -l "$(brew --prefix)/var/log/postgresql@15.log" start
   ```

   If the terminal says `pg_ctl: command not found`, run `echo 'export PATH="$(brew --prefix)/opt/postgresql@15/bin:$PATH"' >> ~/.zshrc`, open a new terminal and try again.

3. **Create an empty database** called `cbos`:

   ```bash
   createdb cbos
   ```

4. **Create your settings file, `.env`.** These three commands copy the template, put your Mac username in the database address, and generate a strong random `AUTH_SECRET`:

   ```bash
   cp .env.example .env
   sed -i '' "s|YOUR_MAC_USERNAME|$(whoami)|" .env
   sed -i '' "s|^AUTH_SECRET=.*|AUTH_SECRET=\"$(openssl rand -base64 48)\"|" .env
   ```

   `.env` is never committed to git. Keep it private. Optionally add a `GROQ_API_KEY` to it to enable the Bandhani Assistant (see [Required environment](#required-environment)).

5. **Create the tables and load the demo data.**

   ```bash
   npx prisma migrate deploy
   npx prisma generate
   npm run seed
   ```

   The seed is safe to run again: it adds missing demo records and never deletes business data. The app itself never migrates, resets or seeds the database on startup.

### Every time you run it

1. Start the database (the `pg_ctl ... start` command from step 2).
2. Start the website:

   ```bash
   npm run dev
   ```

3. Open <http://localhost:3000> and sign in, for example as `owner@cbos.local` with password `Password@123`. All demo accounts are listed under [Demo users](#demo-users).

Pages reload by themselves when you change the code. After editing `.env`, stop the website and start it again.

### Stopping it

1. Press **Ctrl+C** in the terminal where `npm run dev` is running.
2. Stop the database:

   ```bash
   pg_ctl -D "$(brew --prefix)/var/postgresql@15" stop
   ```

The database does not start on its own when the Mac restarts, so start it again (step 2 above) next time.

### After pulling new code

With the database running, bring packages and tables up to date before starting the website:

```bash
npm install
npx prisma migrate deploy
npx prisma generate
```

If you skip `migrate deploy` after an update that adds a table, sign-in can stop working.

### Trying the production version on your computer

Stop `npm run dev` first (both use port 3000), then:

```bash
npm run build
npm run start
```

Production mode refuses to start if `AUTH_SECRET` is shorter than 32 characters. Its sign-in cookie needs HTTPS everywhere except `http://localhost`.

### Putting it online

1. Create a PostgreSQL database with your host and set `DATABASE_URL` to its address.
2. Set `AUTH_SECRET` in the host's environment settings to a **new** value from `openssl rand -base64 48`. Don't reuse your local one.
3. Back up the database, then run `npx prisma migrate deploy` against it before each new version goes live.
4. Build with `npm ci && npx prisma generate && npm run build` and start with `npm run start`.
5. Serve the site over HTTPS only.
6. Don't use the demo accounts online: their password is published in this README. Create the real owner account and remove the `@cbos.local` users, or change their passwords.

Host-specific steps (Vercel, Render, Railway) are in the [Deployment checklist](#deployment-checklist).

### If something goes wrong

| What you see | What to do |
| --- | --- |
| Sign-in says "Sign in is temporarily unavailable", and the terminal shows `Login error` with `Can't reach database server` | The database isn't running. Run `npm run up`, or start it by hand (step 2). |
| The same message, but the terminal mentions the `Session` table | The tables are out of date. Run `npm run setup`. |
| `AUTH_SECRET is not set` | Run `npm run setup` (it generates one), then start the website again. |
| A warning that `AUTH_SECRET is shorter than 32 characters` | Run `npm run setup`: it replaces a short secret with a strong one. |
| "development server is already running (PID …)" | It's already running somewhere. Use it at <http://localhost:3000>, or run `npm run down` first. |
| Another program is using port 3000 | Run `PORT=3001 npm run up` and open <http://localhost:3001>. |
| "Too many failed sign-in attempts" | 10 wrong passwords lock that account for 15 minutes. Wait, or on your own computer run `npm run down` and then `npm run up`. |
| A page shows "Access denied" | That account isn't allowed to use the page. The owner can change it under **Employees** or **Roles & Access**. |
| `createdb` or `pg_ctl`: command not found | Add PostgreSQL to your PATH as described in step 2. |

## All npm scripts

Run any of these from the project folder.

**Running it on your computer**

| Command | What it does |
| --- | --- |
| `npm run setup` | First time, and after pulling new code: installs everything and prepares the database and `.env` (see [Quick commands](#quick-commands)). Safe to repeat. |
| `npm run up` | Starts the database and the website at <http://localhost:3000>. **Ctrl+C** stops the website and leaves the database running. |
| `npm run down` | Stops the website and the database, wherever they were started. |
| `npm run dev` | Starts only the website; the database must already be running. `up` runs this for you. Only one copy can run at a time. |
| `npm run clean` | Deletes the build caches (`.next`, `.next-dev`, `.next-build`). Try it, with the website stopped, if the site behaves oddly after an update. |

**Production**

| Command | What it does |
| --- | --- |
| `npm run build` | Builds the production version into `.next-build`. |
| `npm run start` | Serves that production build. Run `build` first. |

**Checks and tests**

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Checks the TypeScript types across the whole project. |
| `npm test` | Unit tests. They include access-coverage tests that fail if a page or API route is added without a permission check. No database or website needed. |
| `npm run test:e2e` | Playwright browser tests. They need the website running, and they add test customers, stock and purchases, so [use a copy of the database](#testing-against-a-copy-of-the-database). |
| `npm run test:security` | The security attack probe (see [Security model](#security-model)). It needs the website running, works only against `localhost`, and creates and removes its own test records, so [use a copy of the database](#testing-against-a-copy-of-the-database). |
| `npm run lint` | Not set up yet: ESLint isn't installed, so this only asks how you'd like to configure it. `next lint` is also deprecated in Next.js 15.5. |

**Database**

| Command | What it does |
| --- | --- |
| `npm run seed` (same as `npm run db:seed`) | Loads the demo data. **It resets every demo account's password to `Password@123` and reactivates them**, which is why `setup` only runs it on an empty database. |
| `npm run db:studio` | Opens Prisma Studio, a page in your browser for looking at and editing the data. |
| `npm run db:generate` | Regenerates the Prisma database client. `setup` already does this. |
| `npm run db:migrate` | For developers changing `prisma/schema.prisma`: creates a new migration and applies it. If the database doesn't match the migrations it can offer to wipe it, so to bring the tables up to date use `npm run setup` instead. |

### Testing against a copy of the database

The browser tests and the security probe write to the database. To keep your real data clean, run them against a throwaway copy:

1. Run `npm run up`, then press **Ctrl+C**. The website stops and the database keeps running; a copy can only be made while nothing is using the database.
2. Make the copy:

   ```bash
   createdb -T cbos cbos_test
   ```

3. Start the website on the copy:

   ```bash
   DATABASE_URL="postgresql://$(whoami)@localhost:5432/cbos_test?schema=public" npm run up
   ```

4. In a second terminal, run `npm run test:e2e` and/or `npm run test:security`.
5. Press **Ctrl+C**, delete the copy with `dropdb cbos_test`, then run `npm run down`.

## Architecture

```
Browser (React 19 client components)
   │  fetch() via lib/client.ts
   ▼
Next.js 15 App Router
   ├─ middleware.ts         verifies the signed session token, blocks cross-site writes, sets CSP
   ├─ app/(app)/*/page.tsx  23 server-guarded pages (guardedPage) rendering a client view.tsx
   ├─ app/(auth)/login      sign-in page
   └─ app/api/*/route.ts    65 route handlers that authorise the caller themselves
          │
          ├─ lib/auth.ts         checks the session row on every request, reloads the user from the DB
          ├─ lib/page-access.ts  one table of who may open each page (server guard + client shell)
          ├─ lib/permissions.ts  turns role + per-user overrides into a permission list
          ├─ lib/scope.ts        limits non-owners to their own store's records
          └─ lib/prisma.ts       Prisma client
                 │
                 ▼
            PostgreSQL (25 Prisma models)
```

- **Every page is guarded on the server.** Each `page.tsx` is a thin server component, `return guardedPage("/orders", () => <View />)`, and the actual UI lives in the client `view.tsx` next to it. The page is only created after the check passes, so a denied user receives the Access Denied screen and nothing of the page. Guards live in `page.tsx` rather than `layout.tsx` because Next.js renders layouts and pages in parallel, so a layout check cannot stop a page from being sent.
- **Most page views** are client components that load their data from the API, usually in parallel with `Promise.all`.
- **Every API route checks access on the server** (apart from login, logout and the health check). The sidebar hides modules a user can't use, but that is only convenience; the real check is `requireUser(request, "orders.edit")` (see `lib/api.ts`) at the top of each handler.
- **Shared UI** lives in `components/`: the slide-in `Drawer`, `ConfirmDialog`, toasts, the `Cmd+K` global search and the notification centre.

## Key design decisions

- **Sessions are server-side and revocable.** The cookie is a signed JWT that carries only a session id; the `Session` row is checked on every request. Logout, a password change (other devices), an owner password reset, deactivation or a change of sign-in email revoke sessions immediately, so a copied cookie stops working.
- **Permissions are re-read on every request.** The JWT only proves which session you are using. Your permissions are loaded fresh from the database each time, so when the owner changes a role or deactivates someone, it takes effect on their next click instead of when the 12-hour token expires. The trade-off is one extra query per request, which is fine at this scale.
- **Roles plus per-user overrides.** A role gives a default set of permissions; an override can grant or remove a single permission for one employee. `resolvePermissions` applies the role first, then the overrides, and returns the list in a fixed order so it's easy to test.
- **Store scoping is enforced in the query, not the UI.** `storeScope(user)` is spread into Prisma `where` clauses, so a store manager can't see another store's data even by calling the API directly.
- **Search is fast and safe.** The search box waits 250 ms after typing stops, cancels the previous request with an `AbortController`, and the API runs the five entity searches in parallel, returns at most six results each, selects only the fields shown, and skips any entity the user has no permission to view.
- **Accessible drawers and dialogs instead of native `confirm()` / `prompt()`.** The drawer traps focus, closes on Escape, locks page scroll and returns focus to the button that opened it.
- **Tests gate each release:** `tsc --noEmit`, unit tests for permissions, delays, CSV, navigation, sessions and access coverage (`npm test`; it fails if a page or API route is added without a guard), Playwright end-to-end smoke and security tests (`npm run test:e2e`), and the security probe (`npm run test:security`).

## Security model

| Layer | What it enforces |
| --- | --- |
| `middleware.ts` | Every API except login, logout and health needs a validly signed session token (else 401); pages redirect to `/login`. Non-GET API calls from another origin are refused (CSRF). Bodies over 1 MB are refused. A per-request nonce-based Content-Security-Policy. |
| `next.config.ts` | `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, HSTS in production, no `X-Powered-By`. |
| `lib/auth.ts` + `Session` table | Session must exist, match the token's user, be unexpired and unrevoked, and the user must be active. |
| `components/page-guard.tsx` | Server-side page access from `lib/page-access.ts`; owner-only pages (Employees, Roles, Data Health) stay owner-only even with permission overrides. |
| `lib/api.ts` | `requireUser(request, "<permission>")` / `requireOwner` at the top of every handler. |
| `lib/scope.ts` | Store-pinned staff can only read and write their own store's leads, orders, stages, pardons, inventory, purchases, incentives, store revenue and audit trail; they cannot move records to another store. |
| Login | 10 failed attempts per account and 50 per address in 15 minutes return 429; unknown emails take the same time and message as wrong passwords. |
| Exports | CSV cells starting with `= + - @` are neutralised against spreadsheet formula injection. |

Run the probe with `npm run test:security` while the website is running. It creates and removes its own test records, so run it against a [copy of the database](#testing-against-a-copy-of-the-database). To point it at a different address, set `APP_URL`.

Rate-limit counters are kept in memory per server process; move them to a shared store such as Redis if the app is scaled to several instances. The audit is in [`docs/SECURITY_AUDIT.md`](docs/SECURITY_AUDIT.md).

Design notes, QA reports and roadmaps are in [`docs/`](docs/).

## Required environment

Copy `.env.example` to `.env` and configure:

- `DATABASE_URL`: PostgreSQL connection string.
- `AUTH_SECRET`: random secret used to sign the session cookie. Generate one with `openssl rand -base64 48`. It is required (there is no built-in fallback); production refuses to start with fewer than 32 characters, and development warns.
- `GROQ_API_KEY`: optional; required for the owner-only Bandhani Assistant.
- `GROQ_MODEL`: optional; defaults to `llama-3.1-8b-instant`.

`GROQ_API_KEY` is read only by the server route and is never sent to the browser.
After changing `.env`, stop the website (Ctrl+C) and start it again with `npm run up`; Next.js does not reload server environment variables reliably in a running process.
When it runs on your computer (`npm run up` or `npm run dev`), the website intentionally prefers the `.env` values for `GROQ_API_KEY` and `GROQ_MODEL` over stale exported shell values. Production continues to use the deployment platform environment.

## Demo users

All demo passwords are `Password@123`.

| Company status | Email |
| --- | --- |
| Owner | `owner@cbos.local` |
| Manager | `manager@cbos.local` |
| Employee | `employee@cbos.local` |

Default roles: Owner, Store Manager, Stylist, Production Manager, Inventory Team, Purchase Team, Accounts Team, QC Team, and Employee.

## Access model

- The legacy detailed `Role` remains for workflow compatibility.
- `CompanyStatus` provides Owner, Manager, and Employee status.
- Company roles and permissions are stored in PostgreSQL.
- Owner access is unconditional.
- Managers and employees receive assigned role permissions plus employee-specific overrides.
- Permissions and active status are reloaded from Prisma on each authenticated request, so access changes apply after refresh.
- Employees and Roles & Access are owner-only administrative modules.

## ERP features

- Global search in the header with `Cmd+K` or `Ctrl+K`.
- Permission-aware notifications for production delays, risky orders, low stock, pending receipts, follow-ups, and owner pardon requests.
- CSV exports for customers, inventory, purchases, and reports.
- Owner-only Bandhani Assistant backed by concise live Prisma context and Groq, with per-user rate limiting, audit history, and a local data fallback when Groq is unavailable.
- Print-friendly customer and order summaries.
- Role-sensitive dashboard with follow-ups, production bottlenecks, low stock, pending receipts, audit activity, and quick actions.
- Store-scoped inventory, purchase, report, notification, search, and export access.

## Verification commands

```bash
npx prisma validate
npx prisma migrate status
npm run typecheck
npm test
npm run build
```

With the website running on a [copy of the database](#testing-against-a-copy-of-the-database):

```bash
npm run test:e2e
npm run test:security
```

## Multi-profile test checklist

Normal tabs share cookies. Use separate browser profiles, Firefox containers, or incognito sessions.

1. Login as Owner in a normal browser profile.
2. Login as Manager in incognito or another browser profile.
3. Login as Employee in a third profile.
4. As Owner, change a role permission.
5. Refresh Manager and Employee sessions and confirm sidebar and page access update.
6. Create an employee as Owner.
7. Edit that employee's role, company status, store, and permissions.
8. Confirm Manager cannot access employee management.
9. Confirm Employee cannot see or call the owner-only chatbot.
10. Confirm Owner can open Bandhani Assistant. Without `GROQ_API_KEY`, it should return a live local summary rather than fail the page.
11. Use `Cmd/Ctrl+K` and confirm grouped search results.
12. Confirm the notification badge shows unread alerts, mark one as read, then use **Mark all as read** and refresh to verify persistence.
13. Download all four CSV exports and open them in a spreadsheet.
14. Receive a purchase and confirm inventory quantity and movement history update.
15. Add and edit a customer, including address.
16. Recalculate production delays and confirm red stages never return to green.

## Deployment checklist

Required environment variables on every platform:

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Production PostgreSQL connection string with SSL settings required by the provider. |
| `AUTH_SECRET` | Yes | At least 32 characters (`openssl rand -base64 48`). The app refuses to run in production without it. Changing it signs out all users. |
| `GROQ_API_KEY` | No | Enables AI-written Bandhani Assistant responses. Local live summaries work without it. |
| `GROQ_MODEL` | No | Groq model override; defaults to `llama-3.1-8b-instant`. |

Common production checks:

- Use Node.js 20 or newer and run `npm ci`.
- Serve over HTTPS: the session cookie is `Secure` in production and HSTS is sent.
- Run `npx prisma migrate deploy` once per release before the new app handles traffic.
- Never run `prisma migrate reset` against a production database.
- Use `npm run build` as the build command and `npm run start` as the start command.
- Confirm HTTPS, database backups, restore access, and a production owner account before inviting staff.
- Run `npm run typecheck`, `npm test`, and `npm run build` before deployment.

### Vercel

1. Import the repository and set the framework preset to Next.js.
2. Add all required environment variables for Production and Preview as appropriate.
3. Apply migrations from a trusted release machine or CI job with `npx prisma migrate deploy` before promoting the deployment.
4. Set the build command to `npx prisma generate && npm run build`, so Vercel's build cache can't leave an outdated database client. Do not put destructive or development migrations in the Vercel build command.

### Render

1. Create a Web Service and a PostgreSQL database.
2. Set build command to `npm ci && npx prisma generate && npm run build`.
3. Set pre-deploy command to `npx prisma migrate deploy`.
4. Set start command to `npm run start` and add the environment variables above.

### Railway

1. Add PostgreSQL and connect `DATABASE_URL` to the application service.
2. Set build command to `npm ci && npx prisma generate && npm run build`.
3. Set pre-deploy command to `npx prisma migrate deploy`.
4. Set start command to `npm run start` and add `AUTH_SECRET` plus optional Groq variables.

## Store staff final QA

Use a test customer and test order. Do not use a real client until this checklist passes.

1. Open the login page and confirm the Bandhani / Siddhartha Daga name and icon are visible.
2. Sign in with an Owner, Manager, and Employee account in separate private browser windows.
3. Confirm each person sees only the menu items needed for their role and no admin-only empty messages.
4. Search for a customer, order number, and stock item; confirm the results and “last synced” time update.
5. Open notifications, mark one item read, refresh, and confirm it stays read.
6. Add a test lead, convert it to a customer, and verify the customer profile opens.
7. Create a test order and confirm its customer, value, delivery date, measurements, and stages are correct.
8. Print the customer summary and order summary; confirm navigation and action buttons are excluded.
9. Update an employee and a role permission as Owner, then confirm those actions appear in Audit Logs.
10. Ask Bandhani Assistant a business question. Confirm it answers normally or provides a live local summary if Groq is unavailable.
11. Click Sign out, cancel once, then confirm sign out and verify the login page returns.
12. On a phone-sized screen, confirm the sidebar, search, notifications, forms, and tables remain usable.

## Delay rules

- Green: due date is more than two days away.
- Yellow: due within two days, or previously red with an approved owner pardon.
- Red: overdue and incomplete.
- Once red, a stage or order can never return to green.
- Only an Owner can approve or reject a pardon.

Use **Recalculate delays** on Production to persist date-driven status changes. A production deployment can call `POST /api/delays/recalculate` from a protected scheduled job using an authorized session or service strategy.
