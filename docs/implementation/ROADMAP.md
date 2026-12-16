# Implementation Roadmap

Status as of 2026-12-16: Phase 0 and 0.5 done. Phase 1 steps 1–6 done (tenancy tables, columns, backfill, constraints, request context, enforcement); the cross-tenant E2E suite runs in CI and passes. Remaining in Phase 1: RLS (step 7), jobs that run once with several replicas, audit log, permissions with branch scope, refresh tokens, entitlements, `/api/v2`. Several Phase 3/5 items shipped early (venue picker and QR codes, player accounts). Online-payment E2E still needs Razorpay test keys. See PROGRESS.md.

## Recommended order (changed from the brief)

The brief's order is kept in spirit with three changes, each forced by a dependency found in the audit:

1. **New Phase 0.5 — Stabilise.** The current payment and authorization holes (S1–S10) would be copied into
   every tenant. They must be closed, with tests and CI, before tenancy multiplies them.
2. **Core operations engine moves before white-label.** Tenancy rewrites the booking/session/resource tables anyway;
   doing the resource/pricing/booking redesign in the same pass avoids migrating those tables twice.
   QR tokens and branding (Phase 3) then sit on the new model.
3. **System automations move into Phase 1.** Replacing node-cron with BullMQ + outbox is infrastructure every later
   phase relies on (and fixes duplicate execution). Tenant-configurable rules stay in Phase 6.
   Basic plan entitlements move into Phase 1 too (feature gating), billing stays in Phase 8.

```
P0 ─► P0.5 ─► P1 ─► P2 ─► P3 ─► P4 ─► P5 ─► P6 ─► P7
                     │                 ▲             
                     └─────────────────┴──► P8 (platform billing can start after P4)
```

## Phase 0 — Discovery ✅
Deliverables: baseline audit, security audit, market research, competitive analysis, product vision/strategy,
feature matrix, architecture docs, this roadmap. **Done 2026-12-08.**

## Phase 0.5 — Stabilise (est. 1–2 weeks)

| Task | Acceptance criteria |
|---|---|
| Commit `v2-postgres` (by the owner) and generate the baseline Prisma migration | `prisma migrate deploy` on an empty DB reproduces the schema; `db push` no longer used |
| Type-check, lint and build pass | `tsc --noEmit`, `eslint`, `vite build` green in CI |
| Test harness: Vitest + Supertest + a throwaway Postgres/Redis (Docker/Testcontainers) | `npm test` runs locally and in CI |
| GitHub Actions CI | Runs typecheck, lint, tests, build on every push |
| Fix S1/S2: server-computed amounts, `payment_attempts`, verify binds order↔entity and re-fetches payment | Tests: client amount ignored; foreign order id rejected; replay is idempotent |
| Fix S6: raw-body webhook verification + event-id dedupe | Tests with a signed fixture |
| Fix S3/S4/S5/S8: lock down register, confirm, offline, session end/pause/resume/extend | Unauthenticated calls → 401/403 (tests) |
| Booking access token for guests (minimal) | Guest can still pause/extend/end own session after refresh; others cannot |
| Fix S9/S10: authenticated customer sockets, remove client→admin relays | Socket tests |
| Fix S7: phone history behind booking token (OTP later) | Test |
| Rate limiting (S15) on login, booking, payment routes | Test |
| Fail fast on missing secrets (S11); peak hours in branch time zone; money stays float until P4 | Unit tests for pricing in IST |
| QR regression test of the current customer journey (Playwright) | E2E green: scan → book → pay (Razorpay test mode) → timer → extend → order food |

Risks: Razorpay test credentials needed; E2E needs a running stack. Rollback: each fix is a separate commit.

## Phase 1 — SaaS foundation (est. 3–4 weeks)

Tenancy tables and backfill (MULTI_TENANCY §7 steps 1–7), memberships/roles/permissions with branch scope,
refresh-token auth, audit log, request context + Prisma tenant extension + RLS on finance/customer tables,
module structure (`src/modules/*`), outbox + BullMQ worker process, system automations ported off node-cron,
plan entitlements (data only), `/api/v2` skeleton with OpenAPI.
**Acceptance:** cross-tenant test suite green for all routes; A3 runs unchanged as tenant #1; jobs run once with 2 API replicas.

## Phase 2 — Core venue operations (est. 3–4 weeks)

Resource types/resources/zones; services with booking rules; pricing engine (rules, deterministic, snapshot on booking,
100% unit-tested); booking engine with exclusion constraint and holds; sessions with event log; queue derived by join time;
walk-ins via the same engine; typed socket events.
**Acceptance:** concurrency test (N parallel bookings, 1 winner); timer correct after restart; pricing golden tests.

## Phase 3 — White-label & QR (est. 2–3 weeks)

Host-based tenant resolution, subdomains, branding (logo, colours, fonts) applied to guest app/receipts/emails,
QR kinds (venue/branch/zone/station/table/event) with hashed revocable tokens, QR print sheet (PDF), PWA manifest per tenant,
custom domains with verification + TLS (may trail).
**Acceptance:** two tenants on two subdomains with different brands; revoked QR stops working; E2E journey passes per tenant.

## Phase 4 — Payments & finance (est. 4 weeks)

Money → integer paise migration; ledger; payment adapter; refunds with approval; cash drawer and shifts; reconciliation
(gateway vs ledger vs counted cash); expenses/vendors; GST config and invoices; P&L; exports.
**Acceptance:** reports equal ledger sums (property tests); no duplicate charge under webhook replay; shift close shows difference.

## Phase 5 — Customer & commerce (est. 4 weeks)

Customers (phone identity per tenant, consent), memberships, wallets/credits (ledger-backed), loyalty, menus with variants/add-ons/combos,
counter POS, KDS improvements, inventory deduction from orders, suppliers, stock transfers.

## Phase 6 — Automation (tenant rules) (est. 3 weeks)

Rule templates, conditions, actions, approval policies, run history UI, notification adapters (WhatsApp/SMS/email — credentials required).

## Phase 7 — Advanced operations (est. 4–6 weeks, optional by segment)

Hardware adapter layer (smart plug, Android TV), Windows agent MVP (lock/unlock, heartbeat), owner BI (utilisation, peak analysis,
retention, station profitability), AI assistant over verified metrics (clearly labelled).

## Phase 8 — Platform & launch (est. 3–4 weeks)

Platform admin app, plans/subscriptions/billing, usage metering and limits, tenant self-signup and onboarding wizard,
security review/pen test, load tests, backups/restore drill, production deployment, docs.

## Cross-cutting design track

Design system (tokens, components on shadcn/Radix), owner dashboard redesign, staff fast-path screens, guest app performance budget
(< 150 KB JS initial on the QR path, LCP < 2.5 s on 3G — targets to validate). Runs alongside P2–P5.

## Known blockers

- This assistant's sandbox cannot install npm packages or run Docker, so it cannot execute tests or builds itself.
  Either enable package installs in Claude's network settings, or tests run on the owner's machine/CI and results are pasted back.
- Uncommitted `v2-postgres` work must be committed by the owner before Phase 0.5 code lands.
- External credentials needed later: Razorpay test keys, WhatsApp/SMS/email providers, object storage, error tracking, DNS for domains.
