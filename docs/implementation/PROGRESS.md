# Progress Log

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
