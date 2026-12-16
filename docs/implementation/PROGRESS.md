# Progress Log

## 2026-12-17 — Late-night lounge redesign: marketing site, player app, staff panel

**Direction.** A warm, dark lounge instead of the navy "gamer" look: warm charcoal surfaces (`#161513`, cards
`#1c1a18`), cream text (`#efe9de`, secondary `#aaa398`), Joyrack cyan kept for the one thing that matters on a
screen (the LED dot, the main action), and amber/crema only around food and money. Bricolage Grotesque for
headings, Inter for the interface, Geist Mono for every timer, price and count (the `figure` class: mono,
tabular, weight 500). The logo is unchanged. A light theme (warm paper) still works in the app and staff panel.

**Rules we held to** (from [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky, CC BY 4.0, and
[hallmark](https://github.com/nutlope/hallmark), MIT): a 4px grid, one warm neutral ramp, one accent used rarely,
no glows or gradient text, no tracked uppercase labels, weights 400/500/600 only, nested radii (controls 8–10px,
cards 12–16px, panels up to 20px), one easing curve, and only live things animate (the playing-station LED).

**What changed**
- Fonts are self-hosted through Fontsource (`@fontsource-variable/inter`, `@fontsource-variable/bricolage-grotesque`,
  `@fontsource/geist-mono`); the Google Fonts requests are gone from both apps.
- App + staff panel: new tokens in `frontend/src/index.css` and `tailwind.config.ts`; station cards, stat tiles,
  status pills, the session timer, booking chips, menu prices and the venue page restyled; quiet tinted selections
  instead of solid cyan fills; empty "My bookings" state carries a hairline figure
  ([hairline](https://github.com/lucasmarkes/hairline), MIT, `@lucasmarkes/hairline`).
- Marketing site: tokens and type rebuilt; the home page rewritten as a full-height hero with the live station
  board, a hairline-divided feature list and three numbered steps with hairline figures; the phone screenshots in
  `site/public/screens/` re-shot from the redesigned app.
- The hallmark stamp at the top of `site/src/index.css` records what was waived and reworded.

**Checks.** hallmark `sloplint` on the site went from 23 FAIL / 18 REFLEX to 0 FAIL / 2 REFLEX (both are the
hairline step figures, waived in the stamp); kept links 14/14, handlers 9/9. App: 0 FAIL. Backend tsc clean,
vitest 126/126, frontend tsc + build, site tsc + build, Playwright 40/40 on a fresh database with tenancy enforced.

**Not adopted.** Meta's Astryx needs React 19 and StyleX and would replace every component, so it is out of scope
for now. 21st.dev's MCP server needs an account key; it can be added in Claude Code later for new components.

## 2026-12-16 — Rate card: player prices, premium stations, happy hours, longer-session discounts

**One price engine.** `backend/src/lib/rates.ts` (`quote()`) prices every charge for play time: online and cash
bookings, queue joins, counter walk-ins, extensions and the early-end recalculation. `lib/bookingPrice.ts` adds
the venue's happy hours and time zone. The app no longer prices anything itself: it asks
`GET /api/activities/:id/quote?minutes=30,60&players=4&unitId=…` (booking screen, extend screen, counter
walk-in dialog), and the activity list carries `fromPrice` and `offerNow`. So the price a player sees is the price
charged. This also fixes two old display bugs: peak hours were judged by the phone's clock (wrong outside IST), and
the counter dialog showed one session's price for any length of fixed-duration activities.

**Rules** (all optional; with none set, prices are exactly as before, checked by a parity test):
- Activity `playerRates` [{ players, rate }]: 1 player = base rate; players can only pick listed counts (400
  `invalid_players` otherwise).
- Station `label` and `extraPerHour` ("Private room", +₹300/hr).
- Venue `happyHours` [{ label, days, start, end, percent, activityIds }] by the booking's start time, venue time zone.
- Activity `durationDiscounts` [{ minMinutes, percent }].
- Order: rate for players → + station extra → × peak → − the single best offer (offers never stack). Lines in
  the breakdown always add up to the total.
- Bookings and sessions store `players` and `priceDetails` (lines, offer, peak); sessions copy them from the
  booking in all three places a booking becomes a session.
- Ending early re-prices the time played with the same players/station and never charges more than agreed.
- Queue joins are priced without a station extra (the station is assigned later).

**Screens.** Booking: "How many players?", station label and extra, prices per duration from the server, offer
banner, itemised breakdown. Venue page: player prices and long-session discounts per activity, a Deals section.
Home: "x% off now" chip. Staff: Happy hours panel and per-activity player prices / long-session discounts in
Stations & pricing; label and extra per station; players picker and server prices in the counter walk-in dialog;
player count on live station cards.

**Also fixed:** adding a station now checks the activity belongs to the staff member's venue (404 otherwise);
station and activity forms show the server's error and send the staff venue.

**Migration** `20261216170000_rate_card` (additive, defaults keep today's prices; rollback in `prisma/sql/rollback/`).

**Tests actually executed:** all 11 migrations on an empty database; backend `tsc` clean; Vitest 126/126 (new
`test/rates.test.ts`: parity with the old pricing for every pricing type, player rates, station extra + peak,
long-session tiers, happy hours by venue clock/day/activity/time zone, best-offer-wins, lines sum to the total,
player-count rules, settings cleaning); frontend `tsc` clean and build; Playwright 40/40 with isolation enforced
(new `rate-card.api.spec.ts`: settings, refusals incl. another venue's activity in a happy hour, quotes, booking
charged exactly its quote whatever amount the client sends, counter walk-in players; `rate-card.ui.spec.ts`: admin
adds a player price in the activity dialog, player books 4 players and the payment screen shows the quoted price).
Screens checked by screenshot (phone and desktop booking, venue page, Stations & pricing).

**Next on the research list:** party and group enquiries, hour packs (needs the Phase 4 ledger), tournaments.


## 2026-12-16 — Public venue page

Research (gaming café sites, ggLeap's player portal, Indian café listings) showed players check photos, hours,
rig specs, the game list and a WhatsApp/call button before they come over. None of that existed. Built:

**Player app**
- `/venue` page: photo gallery, address with directions, open now / closes at (venue time zone, after-midnight
  closing handled), Call / WhatsApp / Directions / Instagram buttons, about, what you can play (price, setup
  details, searchable game list, Book), amenities, house rules, FAQ, weekly hours with today highlighted.
  `EntertainmentBusiness` JSON-LD for search engines.
- Home: open-now line, icon contact buttons (outside the venue) and a "Photos, games and hours" link.
- Booking screen: collapsible "The setup and N games". Venue picker: cover photo.

**Staff panel**
- New **Venue page** editor (admin): photos (resized to ≤1600 px JPEG in the browser, which also drops EXIF
  location; up to 12; reorder, caption, delete), basics, contact, opening hours (per day, closed days, overnight,
  copy Monday), amenities (suggestions + custom), house rules, FAQ with common starters. Save bar with discard and
  a leave-page warning. Added to the setup checklist on Overview.
- Stations & pricing: "Setup details" and "Games" per activity (one per line). The form now shows the server's
  error message and sends the staff venue (`X-Tenant`).

**API**
- `GET /api/venue` returns the profile and photos; `PATCH /api/venue` accepts about, phone, whatsapp, email,
  mapUrl, instagram, hours, amenities, rules, faq (cleaned in `lib/venueProfile.ts`; 400 with `field` on errors).
- Photos: `POST /api/venue/photos` (multipart, 3 MB, admin), `PATCH /photos/order`, `PATCH /photos/:id` (caption),
  `DELETE /photos/:id`, public `GET /photos/:id` (one-year immutable cache, ETag, `nosniff`, CORP cross-origin).
  The image type comes from the file's bytes (JPEG/PNG/WebP only), so SVG/HTML can never be stored or served.
- Activities: `features` and `games` lists. `GET /api/venues` includes `coverUrl`.
- Migration `20261216150000_venue_page` (additive; rollback in `prisma/sql/rollback/`). Photos live in Postgres
  (`venue_photos.data`) until object storage exists; at ~300 KB × 12 per venue that is fine for now.

**Tests actually executed** (same sandbox setup as the entry below): all 10 migrations on an empty database;
backend `tsc` clean, Vitest 113/113 (new `test/venueProfile.test.ts`: validation, phone/WhatsApp, links,
Instagram, hours, lists, FAQ, image sniffing incl. SVG/HTML refusal); frontend `tsc` clean, build; Playwright
33/33 with isolation enforced (new `venue-page.api.spec.ts`: profile, validation, permissions, photo
upload/serve/reorder/refuse, cross-venue; `venue-page.ui.spec.ts`: admin uploads a photo, edits, saves, player
sees it). Screens checked by screenshot at phone and desktop sizes. Not run: Prisma drift check (CI runs it).

**Next on the same research list:** rate-card options (per-controller pricing, private rooms, happy hours,
long-session discounts), party and group enquiries, hour packs, tournaments.


## 2026-12-16 — Status check: E2E suite revived, cross-venue booking read closed

**Status found:** `main` at PR #10. Backend typecheck clean, 99 unit tests passed, frontend and site build. The E2E
suites had drifted from the Dec 11–12 work and could not have passed in CI, and the cross-tenant suite was still
switched off in CI although enforcement shipped on Dec 12.

**Fixed**
- **Security (S26):** `followBookingVenue` (added in c367977 so players can reopen their own booking from another
  venue's page) moved *any* caller into the booking's venue. An anonymous request from venue B with a venue A booking
  or session id got A's booking (200). Now a request only follows the booking when it holds that booking's guest
  token, or a valid player sign-in for the booking's venue; everyone else stays in their own venue and gets 404.
  Files: `middleware/bookingVenue.ts`, `middleware/customerAuth.ts` (`customerTokenTenant`).
- Isolation fixture: the second-venue staff login had no confirmed email, so the new email check refused it and the
  whole cross-tenant suite stopped at setup (`prisma/seed.ts`).
- E2E access test used the removed `POST /auth/register`; it now checks `POST /auth/invites` (anonymous 401,
  staff 403).
- Browser E2E rewritten for the current screens: `?v=<venue>` in the scan URL (needed with two venues), station
  radios, "Pay at the counter" flow, menu "View order" and the new checkout fields.
- CI: `E2E_TENANCY_ENFORCED=true`, so the isolation suite runs; new frontend type-check step.
- Frontend type errors (`Session.actualStartTime/actualEndTime`, `ActivityType` import) fixed; `tsc` clean.

**Tests actually executed** (cloud sandbox: Postgres 16, Redis 7, Prisma 5.22 on its bundled WASM engine through
`@prisma/adapter-pg`, because the native engine download is blocked there; app code unchanged for this):
- All 9 migrations applied in order to an empty database; seed with `SEED_ISOLATION_FIXTURE=true`.
- Backend `tsc --noEmit` clean; Vitest 102/102 (new cases in `test/bookingVenue.test.ts`).
- Playwright, `E2E_TENANCY_ENFORCED=true`, fresh database: **26/26** (24 API incl. 9 isolation, 2 browser in
  Chrome). The new isolation case was 200 before the fix and 404 after; the "player reopens own booking from
  another venue" case passes with the booking token and with a player sign-in.
- Frontend `tsc` clean and `vite build`; site build.
- Not run: Prisma drift check (needs the schema engine), Docker images, Razorpay online payment, websockets.

**Known issues carried forward:** frontend lint (398 errors, mostly `no-explicit-any`; non-blocking in CI);
`GET /reservations/:id` and `GET /sessions/:id` stay readable by id within a venue without a token (ids are random
UUIDs; tighten with the Phase 2 booking engine); root `package-lock.json` is out of sync with `backend/package.json`
(vitest), so `npm ci` fails (CI uses `npm install`); regenerate the lockfile on a machine with npm access.

**Next:** Phase 1 remainder: jobs that run once with several API replicas (outbox + BullMQ or a Redis lock as a
first step), RLS on finance and customer tables (step 7), audit log, permissions with branch scope.


## 2026-12-11 – 12 — Shipped but not logged at the time (reconstructed from git)

- **Customer app:** Joyrack brand and dark theme, desktop layouts; phone sign-in with one-time codes (then email
  codes); check-in to start time for bookings made away from the venue; redesigned checkout, payment, receipt,
  find-a-booking. Players pick a venue (`?v=` / QR, `/venues` list); QR codes for every venue and station.
- **Tenancy step 6 (enforcement):** `TENANCY_MODE=enforce` is the default. Queries inside a request are limited to
  its venue; revenue SQL filters by venue; staff sockets join only their venue's rooms; cron jobs and webhooks run
  as the row's venue. Player requests by booking id follow the booking's venue (tightened on 2026-12-16).
- **Accounts:** staff sign in by email or username; venue sign-up with email confirmation; forgot/reset/change
  password; team page with invites and roles (migrations `20261212150000_accounts`, `20261212160000_customer_email`,
  plus `20261212090000_customers`). Transactional email through Resend.
- **Staff panel v2:** grouped sidebar, live strip, empty/loading/error states; counter mode (walk-ins, settle with
  cash/UPI/card); queue fairness fixes (no jumping the line, stations claimed before confirming).
- **Ops:** one-command local stack (`npm run dev:local`), Joyrack marketing site, Dokploy deployment for
  `rentrik.in` (DEPLOY.md), production seed fixes.

**Tests actually executed:** not recorded at the time.


## 2026-12-09 — Phase 1, step 6 prep: cross-tenant isolation suite

- `e2e/tests/isolation.api.spec.ts`: second tenant "e2e-other" (staff `other-staff`, verified domain
  `other.e2e.test`, activity, active session, food order) vs A3. Checks staff lists, reads/actions by id, `X-Tenant`
  abuse, guest catalogue by domain, inventory and revenue.
- Fixture: `seedIsolationFixture()` in `prisma/seed.ts`, only with `SEED_ISOLATION_FIXTURE=true` (CI e2e job sets it
  plus `DEFAULT_TENANT_SLUG=a3-house`). Every fixture row passes its tenantId explicitly.
- The isolation assertions are skipped until `E2E_TENANCY_ENFORCED=true`; they are expected to fail today. Step 6
  enables enforcement and flips that flag in CI. The fixture checks run now, so the second tenant must not break
  A3's journeys (it also exercises `DEFAULT_TENANT_SLUG` with two tenants).

**Tests actually executed:** none.


## 2026-12-09 — Phase 1, step 5: request tenant context + log-only isolation

**What changed**
- `lib/requestContext.ts`: AsyncLocalStorage context `{ tenantId, branchId, source, userId, path }` and the pure
  decision `chooseTenant()`.
- `middleware/tenantContext.ts` on every `/api` request. Order: staff membership (an `X-Tenant` header may only pick
  among the user's own memberships, then the site's domain picks, then a single membership wins); guest → verified
  `tenant_domains` hostname from `Origin` (the venue site calls the API cross-origin), else `Host`; else the install
  default. Staff in several tenants with nothing selecting one get **no** context — never a guess. Domain lookups
  are cached 60 s.
- Prisma extension (`lib/tenancy.ts`) now: stamps new rows with the **request's** tenant (default only outside
  requests), and with `TENANCY_MODE=log` (default) warns, at most once a minute per model/operation, when a query
  inside a request returns rows of another tenant — what step 6 enforcement would hide. `TENANCY_MODE=off` disables it.
- Unit tests: `test/requestContext.test.ts`.

**Behaviour change for A3:** none. One tenant, so every request resolves to it and nothing is reported.

**Not yet:** enforcement (step 6: inject `tenantId` filters, refuse tenant-scoped queries without context, jobs and
websockets run with explicit context), RLS (step 7), domain-based guest app (step 8).

**Rollback:** remove `app.use('/api', tenantContext)` in `server.ts` (stamping falls back to the default tenant).

**Tests actually executed:** none; local typecheck shows only stale-Prisma-client errors.


## 2026-12-09 — Phase 1, step 4: tenant required + per-tenant uniques

**What changed**
- Migration `20261209090000_tenant_required`: refuses to run (naming the table) if any business row still has no
  tenant; then adds `CHECK ("tenantId" IS NOT NULL)` to all 15 business tables (`NOT VALID` + `VALIDATE` to keep
  locks short).
- Global uniques become per tenant: `menu_categories` name and slug, `inventory_categories` name,
  `inventory_items` sku.
- Inventory CSV import looks categories and SKUs up within the default tenant (`lib/tenantScope.ts`).
- Rollback: `prisma/sql/rollback/20261209090000_tenant_required.sql`.

**Decision: CHECK instead of NOT NULL in schema.prisma.** A required `tenantId` in the schema makes Prisma's
TypeScript create types demand it at ~20 call sites that today rely on the default-scope extension. Prisma ignores
CHECK constraints (no drift), so the database enforces the rule now and the schema flips to required when the
request context passes a tenant on every write (step 5/6). `branchId` stays optional (menu and inventory can be
tenant-wide).

**Known gap:** create handlers that pre-check name uniqueness with a global lookup (e.g. menu categories) would
block the same name in a second tenant. Harmless with one tenant; fixed with the request context.

**Tests actually executed:** none. Local typecheck errors are only the stale Prisma client (`tenantId_name`,
`tenantId_sku`). CI decides.


## 2026-12-08 — Phase 1, steps 2–3: tenantId on business tables + backfill

**What changed**
- Nullable `tenantId` (FK → tenants, `RESTRICT`) + index on all 15 business tables; nullable `branchId` on the
  branch-scoped ones (activities, reservations, waiting_queue, sessions, food_orders, inventory_items).
  `users` stays platform-level (memberships link users to tenants).
- Migration `20261208180000_tenant_columns` (DDL) and `20261208180100_tenant_backfill` (fills NULLs with tenant
  `a3-house` / branch `main`; idempotent; no-op on a fresh database).
- `src/lib/tenancy.ts` + Prisma client extension (`config/database.ts`): every create/createMany/upsert of a
  tenant-scoped model — including nested creates — gets the install's default tenant/branch unless the caller set
  one. Default = `DEFAULT_TENANT_SLUG`, else the only tenant; with several tenants and no setting nothing is stamped
  (logged), never guessed. Reads are not filtered yet (step 5/6).
- The seed now uses the app client, so sample data gets the demo tenant.
- Unit tests: `test/tenancy.test.ts`.
- Rollback: `prisma/sql/rollback/20261208180000_tenant_columns.sql` (drops the columns; no business data lost).

**Why stamp now:** step 4 makes the columns NOT NULL. Without stamping, rows created between the backfill and
step 4 would block that migration.

**Tests actually executed:** none (needs a regenerated Prisma client; CI runs migrations, drift check, typecheck,
unit and E2E tests).

**Next (step 4):** NOT NULL + per-tenant unique indexes (`menu_categories.name/slug`, `inventory_categories.name`,
`inventory_items.sku` become unique per tenant), after CI confirms no NULLs remain.


## 2026-12-08 — Phase 1, step 1: tenancy tables (MULTI_TENANCY §7 step 1)

**What changed**
- Schema: `tenants`, `branches`, `zones`, `memberships`, `tenant_domains` (+ `User.memberships`). Nothing reads them yet.
- Migration `20261208170000_tenancy_foundation` (hand-written to Prisma's conventions). On an install with data it
  creates tenant `a3-house` "A3 House of Friends", branch `main`, and one membership per user with the user's
  current role. On an empty database it creates nothing — the seed does (`SEED_TENANT_SLUG`/`SEED_TENANT_NAME`),
  so a fresh white-label install never inherits A3.
- Rollback: `backend/prisma/sql/rollback/20261208170000_tenancy_foundation.sql` (drops the five tables and the
  migration record; no existing table is touched).
- CI backend job now has Postgres: applies all migrations to an empty DB and fails on drift between
  `prisma/migrations` and `schema.prisma` (ignoring the raw-SQL partial index). This is what verifies hand-written
  migrations from now on.

**Decisions**
- Tenant FKs are `RESTRICT`: deleting a tenant must be an explicit offboarding job, never a cascade.
- Branch-scoped permissions (branch list on memberships) are deferred to the permissions work later in Phase 1.

**Tests actually executed:** none. Typecheck/seed need a regenerated Prisma client; CI runs migrate deploy, drift
check, typecheck, unit tests and E2E (which seeds through the new tenant code).

**Next (step 2):** nullable `tenantId` (+ `branchId` where relevant) on business tables, backfilled to `a3-house`.


## 2026-12-08 — Phase 0.5, batch 6: E2E in CI

- New `e2e` job in `.github/workflows/ci.yml` (after backend + frontend jobs): `docker compose up -d --build`, waits
  for `/health` and the frontend, runs the Playwright API + browser suites, prints backend/frontend logs on failure,
  uploads the HTML report as the `playwright-report` artifact, then `docker compose down -v`.
- Uses the dev compose file and its throwaway secrets; the runner's database is fresh every time.
- Gate for Phase 1: this job green on `main`.

**Tests actually executed:** YAML parse only. The job itself runs for the first time on the next push.


## 2026-12-08 — Phase 0.5, batch 5: cash choice needs the guest token (S25)

**What changed**
- S25 (found while writing E2E): `POST /payments/offline` accepted any booking/session/order id, so anyone who
  learned an id could move someone else's unpaid booking to "cash, pending approval". It now goes through
  `staffOrGuest` (`paymentEntityAccess` in `middleware/guestAccess.ts`): staff, or the guest holding that entity's
  token. Unknown ids → 404, others → 403. The frontend already sends `X-Guest-Tokens` on every API call.
- Records created before guest tokens existed have no token, so only staff can mark those as cash.
- Fixed a type error in `orderController.resolveMenuItem` (`isUuid` narrowed `ref` to `never`) that would have failed
  the CI typecheck.
- E2E API spec sends the guest token for cash and checks the anonymous (403) and unknown-id (404) cases.

**Tests actually executed:** `tsc --noEmit` on the backend against the Prisma client currently installed on the
owner's machine. That client predates the batch 2 schema, so errors mentioning `accessTokenHash`/`providerEventId`
(and two follow-on errors in `createOrder`) were expected and ignored; no other errors. Not re-run after
`prisma generate`. Unit tests and E2E not run.


## 2026-12-08 — Phase 0.5, batch 4: QR journey end-to-end tests

**What changed**
- New `e2e/` Playwright project (standalone, not an npm workspace, so app images don't pull Playwright).
- `api` project: QR booking → cash → staff approval → session on the booked station with the scanned table →
  guest pause/resume with token (anonymous and wrong token → 403) → staff-only extend → end frees the station and
  completes the booking; QR food order → cash → no second downgrade; access rules (approve, register, revenue,
  phone lookups, forged payment signature).
- `ui` project (Pixel 7 viewport): scan URL → book → cash → staff approves (API) → session active; menu → checkout →
  cash → order confirmation.
- Tests run against a running stack (`docker compose up`), tag data with `branch=e2e`, and end every session they start.

**Not covered:** Razorpay online payment (needs test keys + hosted checkout), websockets, admin/kitchen UI.
CI: added in batch 6 (compose-based `e2e` job).

**Tests actually executed:** none. Playwright is not installable from this environment. The selectors were written
against the current page source but have not been run; expect a first-run fix or two.

**Owner steps:** `cd e2e && npm install && npm run install:browsers && npm test` with the stack up.


## 2026-12-08 — Phase 0.5, batch 3: versioned migrations + database guard

**What changed**
- `npm run db:baseline --workspace=backend` (new, `backend/scripts/baseline-migrations.mjs`): generates
  `prisma/migrations/0_init` from the schema with `prisma migrate diff` (no database needed) and adds the raw-SQL
  guard migration from `prisma/sql/`. Must be run once on a machine with npm access, then committed.
- Guard `sessions_one_active_per_unit`: partial unique index — at most one active/paused session per station.
  The migration refuses to run (clear error) if duplicates already exist instead of deleting anything.
- Entrypoint: runs `migrate deploy` when migrations exist; for a database created by `db push` (Prisma P3005) and
  `ARCHIVE_UNMIGRATED_DB=true` (dev compose only) it renames the old `public` schema to `legacy_<timestamp>`
  (data kept), creates a clean `public` and deploys all migrations.
  Any other migration failure stops the container instead of starting on a half-migrated database.
- `withClaimedUnit` turns the guard's unique violation into a clear 409.
- Ending a session (customer/staff end, queue end) now marks its booking `completed`; before, an early-ended session
  kept the station "booked" until the original end time, blocking new bookings.

**Why not a booking exclusion constraint yet:** queue bookings get their station later with their original time
window, so a `tstzrange` exclusion on today's `reservations` table could reject valid queue assignments. It belongs to
the Phase 2 booking engine (holds with real windows). Double-booking is covered now by the per-unit lock, atomic unit
claim and this guard.

**Tests actually executed:** `sh -n` on the entrypoint and `node --check` on the baseline script (syntax only).
Nothing else executed. The SQL has not run against Postgres yet.

**Owner steps:** `npm run db:baseline --workspace=backend` → commit `backend/prisma/migrations` → restart the stack.


## 2026-12-08 — Phase 0.5, batch 2: guest access tokens

**What changed**
- New `lib/guestAccess.ts` (backend): issue/hash/parse/match tokens. Token returned once as `accessToken` from
  `POST /reservations`, `/reservations/join-queue`, `/orders`, `/sessions`, `/sessions/challenge`; hash stored in new
  nullable `accessTokenHash` columns on `reservations`, `sessions`, `food_orders`. Sessions started from a booking
  (online payment, cash approval, queue assign, staff confirm) copy the booking's hash.
- New `middleware/guestAccess.ts`: `staffOrGuest` (staff JWT or matching token; 403 otherwise, 404 for unknown ids).
  Applied to session end/pause/resume/vote-winner and queue exit. Phone history endpoints now staff-only.
- Sockets: phone registration and booking rooms require a matching token; denied joins get `access_denied`.
- Session extend now bills the extra time (amount/baseAmount/durationMinutes); still staff-only.
- Frontend: `lib/guestAccess.ts` stores tokens (localStorage, newest 30); `apiRequest` sends `X-Guest-Tokens`;
  create calls save the returned token; `useWebSocket.emit` adds `guest_tokens` to private subscriptions;
  the extend page tells customers to ask staff instead of showing a raw auth error.
- Tests: `backend/test/guestAccess.test.ts`.

**Migrations:** three nullable columns, applied by `prisma db push` on container start. Existing rows keep `NULL`
(those bookings are staff-controlled only).

**Tests actually executed:** guest-token and batch-1 helper assertions run with `tsx` in the sandbox — passed.
**Not executed:** Vitest, type-check, frontend build, API/E2E tests. CI runs on push.

**Manual checks (owner):** book on phone A → timer page can end the session; open the same session id on phone B →
end is refused (403) and live updates don't arrive; cash booking approved by staff → customer's timer still controllable;
food order status updates still reach the customer; staff panel pause/resume still work.

**Known limits:** a customer who clears browser storage or switches device loses control of the booking (staff can act);
cross-device history via phone OTP is a later item. Rate-limit store is in-memory.

**Next in Phase 0.5:** baseline Prisma migration + booking exclusion constraint; Playwright QR journey; Redis rate-limit store.


## 2026-12-08 — Phase 0.5, batch 1: payment & access fixes (in progress)

**What changed** (backend unless noted)
- Payments: server-side amounts; Razorpay order bound to its entity; payment re-fetched and checked
  (order, status, amount) before confirming; idempotent retries; raw-body webhook verification with
  event-id dedupe; captured webhooks re-validated; failed attempts no longer lock a reservation.
- Access: admin-only registration; staff-only reservation confirm; customers can only declare cash on unpaid
  sessions/orders; revenue for admin/staff only; public queue joins always pay-at-counter.
- Sockets: removed customer→staff event relays; server emits payment notifications; no JWT fallback secret.
- Startup: fails fast without `JWT_SECRET`/`DATABASE_URL`.
- Concurrency: per-unit booking lock; atomic unit claim (`withClaimedUnit`) before every session start
  (booking confirm, cash approval, queue assign, walk-in/session create, challenge), released if the insert fails.
- Pricing: peak hours in venue time zone (`BUSINESS_TIMEZONE`, default `Asia/Kolkata`).
- Rate limiting (in-memory) on `/api`, auth and public writes.
- Frontend: payment page no longer calls the staff-only confirm endpoint; admin registration keeps the admin logged in.
- Tests: Vitest added (`backend/test/`): payment signature/verification helpers, pricing incl. time zones.
- CI: `.github/workflows/ci.yml` — backend typecheck + tests, frontend build (+ non-blocking lint).

**Files:** `backend/src/{server.ts, config/env.ts, middleware/rateLimit.ts, lib/paymentSecurity.ts, lib/units.ts, lib/pricing.ts,
controllers/{payment,reservation,approval,queue,session}Controller.ts, routes/{auth,reservation,payment,order,session,revenue}Routes.ts,
websocket/server.ts}`, `backend/prisma/schema.prisma` (+`PaymentEvent.providerEventId` unique), `backend/package.json`
(+vitest, `test`, `typecheck`), `backend/test/*`, `frontend/src/{lib/api.ts, pages/Payment.tsx}`, `.github/workflows/ci.yml`.

**Migrations:** schema change applied by `prisma db push` on container start (no migration files yet).

**Tests actually executed:** the assertions in `backend/test/*.test.ts` for the pure helpers (signatures, payment checks,
paise conversion, peak hours in IST, price calculation) were run with `tsx` in the assistant's sandbox — all passed.
**Not executed:** Vitest itself, `tsc` type-check, frontend build, any API/integration/E2E test (no npm access in the
sandbox). CI will run typecheck + Vitest + build on the next push.

**Manual checks needed (owner):** Razorpay test-mode booking end to end; cash booking → staff approval; food order with
cash and online; admin creates a staff account and stays logged in; a webhook from the Razorpay dashboard (test mode)
is accepted once and its replay is ignored.

**Still open in Phase 0.5:** guest booking access tokens (S7/S8/S9), baseline Prisma migration + booking exclusion
constraint, Playwright QR journey test, Redis-backed rate limit store.


## 2026-12-08 — Phase 0: Discovery (complete)

**What changed:** documentation only, under `docs/`. No application code, schema or configuration was modified.

**Files added**
- `docs/README.md`
- `docs/implementation/BASELINE_AUDIT.md`, `ROADMAP.md`, `PROGRESS.md`
- `docs/security/SECURITY_AUDIT.md`
- `docs/product/PRODUCT_VISION.md`, `MARKET_RESEARCH.md`, `COMPETITIVE_ANALYSIS.md`, `PRODUCT_STRATEGY.md`, `FEATURE_MATRIX.md`
- `docs/architecture/SYSTEM_ARCHITECTURE.md`, `MULTI_TENANCY.md`, `DATABASE_DESIGN.md`, `AUTOMATION_ENGINE.md`, `INTEGRATION_ARCHITECTURE.md`

**Key findings**
- 21 security findings, 4 Critical (client-chosen payment amount; payment not bound to booking; public admin registration;
  public booking confirmation). See SECURITY_AUDIT.md.
- Double booking is possible; node-cron jobs duplicate when scaled; peak-hour pricing uses UTC inside Docker.
- No automated tests exist.

**Architectural decisions (proposed, not yet implemented)**
- Modular monolith on the existing stack (Express, Prisma, Postgres, Redis, Socket.io).
- Tenancy: shared schema + `tenant_id` + Prisma extension + Postgres RLS + composite FKs.
- BullMQ + transactional outbox replace node-cron.
- Money as integer paise with an append-only ledger.
- Roadmap reordered: Phase 0.5 Stabilise added; core operations before white-label.

**Migrations:** none.

**Tests executed:** none. (No tests exist; the sandbox used for this phase cannot install packages or run Docker.)

**Known issues carried forward:** all findings in BASELINE_AUDIT.md §3–5 and SECURITY_AUDIT.md §1.

**Next phase:** Phase 0.5 — Stabilise (see ROADMAP.md). Blocked on: owner committing `v2-postgres`, a way to run tests
(CI or local), Razorpay test keys.
