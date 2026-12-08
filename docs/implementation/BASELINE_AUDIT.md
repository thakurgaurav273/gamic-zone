# Baseline Audit — A3 House of Friends (branch `v2-postgres`)

Audit date: 2026-12-08 · Scope: whole repository at the staged `v2-postgres` state (not yet committed).
Method: static reading of every backend file, frontend routes/pages, Prisma schema, Docker files.
**Nothing was executed**: no type-check, lint, tests or build have run against this branch yet
(the audit environment had no package-registry access). Every "works" below means "the code path
exists and reads correctly", not "verified at runtime".

Related: [Security audit](../security/SECURITY_AUDIT.md) · [Roadmap](ROADMAP.md)

---

## 1. Repository map

```
a3-house-of-friends/                 npm workspaces monorepo
├── docker-compose.yml               dev stack: postgres:16, redis:7, backend (tsx watch), frontend (vite)
├── docker-compose.prod.yml          compiled backend + nginx frontend
├── backend/                         Express 4 + TypeScript (ESM), Prisma 5, ioredis, Socket.io 4
│   ├── prisma/schema.prisma         16 tables, UUID keys, status columns as text
│   ├── prisma/seed.ts               idempotent seed (users, activities, menu, inventory)
│   ├── docker/entrypoint.sh         prisma generate → migrate deploy | db push → seed → exec
│   └── src/
│       ├── server.ts                app wiring, CORS, routes, cron import, keep-alive
│       ├── config/                  database.ts (Prisma client), redis.ts (client + locks + cache)
│       ├── routes/ (9 files)        85 endpoints
│       ├── controllers/ (10 files)  all business logic lives here (~4.6k lines)
│       ├── lib/                     pricing.ts, queueManager.ts, lookups.ts, dateUtils.ts
│       ├── jobs/                    sessionManager.ts (6 node-cron jobs), keepAlive.ts
│       ├── websocket/server.ts      /customer, /admin, /staff namespaces + Redis adapter
│       ├── middleware/              auth (JWT, roles), validator (Zod), errorHandler (Prisma mapping)
│       └── types/domain.ts          status unions, JSON helpers, isUuid
└── frontend/                        React 18 + Vite 7 + TanStack Query + shadcn/Radix + Tailwind
    └── src/
        ├── App.tsx                  29 routes: 14 customer, 12 admin, 3 chef
        ├── pages/ (15) admin/ (12) chef/ (3)
        ├── components/ admin/ (6) chef/ ui/ (50 shadcn primitives)
        ├── hooks/useWebSocket.ts    socket.io client per namespace
        └── lib/api.ts               679-line API client
```

## 2. Existing capabilities

| Area | Capability | State |
|---|---|---|
| Activities | Activity CRUD with per-minute / per-hour / fixed-block pricing, min duration, buffer, peak multiplier; units (stations) with status | Works |
| Customer booking | QR landing → pick activity/unit/duration → name+phone → price → pay (Razorpay) or cash | Works, **payment integrity broken** (see §4) |
| Waiting queue | Per-activity queue with positions; customer notified when a unit frees | Works; position assignment racy |
| Sessions | Live timer over WebSocket, pause/resume (paused time added back), extend, end with pro-rata re-price | Works |
| Challenge sessions | 2+ players, per-player pricing, vote or staff-selected winner | Works |
| Walk-ins | Staff books in person, optional food in same step | Works |
| Cash approval | Cash bookings wait in `pending_approval` until staff approve | Works, **bypassable** (see §4) |
| Food | Menu categories/items, QR ordering, kitchen board (pending→preparing→ready→served), live status to customer | Works |
| Payments | Razorpay order, checkout signature verify, webhooks logged to `payment_events`, offline marking | Works, **insecure** |
| Revenue | Totals, breakdown by category, daily trend, CSV export | Works (revenue only; no costs, no reconciliation) |
| Inventory | Items, categories, stock transactions, equipment assignment to units, maintenance logs, CSV import/export | Works |
| Roles | admin / staff / chef via JWT | Works, coarse |
| Real-time | Socket.io with Redis adapter | Works, **customer namespace unauthenticated** |
| Infra | Docker Compose dev + prod, Render config | Present, not yet run successfully end-to-end |

## 3. Working vs incomplete

**Incomplete or broken features found in code**

| Feature | Finding | File |
|---|---|---|
| Admin "force end session" socket command | Imports `endSession` but never calls it; replies success | `websocket/server.ts` |
| Scheduled sessions | Cron starts `scheduled` sessions only within a 5-minute window; a session missed for >5 min (server down) stays `scheduled` forever | `jobs/sessionManager.ts` |
| Reservation completion | Cron sets reservation status `completed`, which is not in the documented status set | `jobs/sessionManager.ts` |
| Peak-hour pricing | `isPeakHour` uses server-local time; in Docker (UTC) "6–10 pm" is evaluated in UTC, i.e. 11:30 pm–3:30 am IST | `lib/pricing.ts` |
| Business day | Hard-coded IST + 4 am boundary — blocks other time zones | `lib/dateUtils.ts` |
| Legacy customer routes | `/join-queue`, `/queue-status` kept "for backward compatibility" alongside the new flow | `App.tsx` |
| Two queue pages | `/admin/queue` and `/admin/approvals-queue` overlap | `pages/admin` |
| Activity delete | Cascades away all historical sessions/reservations of that activity (v2 change) — destroys revenue history | `controllers/activityController.ts` |
| Tests | None exist in any workspace | — |

## 4. Critical bugs (summary — details in the security audit)

1. **Customer chooses the payment amount.** `POST /payments/create-order` uses `amount` from the request body.
2. **Payments are not bound to the entity.** `POST /payments/verify` checks the Razorpay signature but not that
   the Razorpay order belongs to the `entityId`/`type` sent, nor the amount → one cheap valid payment can confirm any booking.
3. **Public booking confirmation** `POST /reservations/:id/confirm` starts a session with any `paymentId`.
4. **Public offline marking** `POST /payments/offline` marks any session/order as paid offline.
5. **Public registration with role** `POST /auth/register` → anyone can become admin.
6. **Double booking** possible: the Redis lock key includes the exact start time, so two overlapping bookings with
   different start times both pass; no database constraint backs it.
7. **Duplicate cron execution** when more than one backend instance runs (node-cron runs in every process).

## 5. Technical debt

- **Fat controllers**: ~4.6k lines of business logic in HTTP controllers; session start logic is duplicated in
  5 places (reservation confirm, queue assign, approval, payment verify, walk-in).
- **No domain layer / service boundaries**; no transaction around multi-step state changes
  (reservation update → session create → unit update → queue update are separate writes).
- **Status values as free text**: allowed values enforced only by convention.
- **Money as `Float`**: rounding drift risk; should be integer minor units (paise).
- **Dates**: business logic mixes server-local time and hard-coded IST.
- **Socket events** are the source of truth for UI refresh, but payloads are ad hoc and untyped.
- **Frontend**: 679-line hand-written API client; many `any` types; localStorage used for session recovery in 11 files.
- **Observability**: `console.log` only, no request IDs, no error tracking, `/health` doesn't check DB/Redis.
- **Config**: JWT fallback secret `'secret'` in the socket layer.
- **Lockfiles** still reference MongoDB packages until `npm install` is re-run.
- **No migrations** yet (`db push`), so no migration history to roll back to.

## 6. Missing capabilities (relative to the SaaS target)

Multi-tenancy, branches/zones as first-class entities, configurable resource types, a real pricing engine
(rules, promotions, memberships), customer CRM (customers exist only as name+phone copied onto rows),
wallets/credits, ledger and reconciliation, expenses/P&L, cash drawer and shifts, audit log, permissions
beyond 3 roles, notifications (SMS/WhatsApp/email), automation engine, hardware integration, platform admin,
subscription billing, white-label/branding, secure QR tokens, automated tests, CI.

## 7. Reusable assets worth keeping

| Asset | Why keep |
|---|---|
| Customer QR journey (pages + flows) | The product's core advantage; preserve UX, re-point to tenant-aware APIs |
| Session lifecycle semantics (pause adds time back, pro-rata end, challenge voting) | Real operational knowledge |
| Kitchen board + order status flow | Works; needs tenant scoping |
| Inventory model (assignments, maintenance, stock tx) | Close to the target model |
| shadcn/Radix component set | Good base for a design system |
| Socket.io + Redis adapter | Right tool for live timers; needs auth + typed events |
| Prisma schema (v2) | Good starting point; add tenant/branch keys, money as integers |

## 8. Recommended architecture changes (headline)

1. Stabilise first (Phase 0.5): close the payment/authorization holes, add a test harness and CI,
   commit `v2-postgres`, create the first real Prisma migration.
2. Extract a **domain layer** (booking, session, payment, pricing services) out of controllers before adding tenancy.
3. Introduce tenancy as `tenantId` on every business table, enforced by a Prisma client extension
   **and** Postgres row-level security (see [MULTI_TENANCY.md](../architecture/MULTI_TENANCY.md)).
4. Replace node-cron with BullMQ + a transactional outbox (see [AUTOMATION_ENGINE.md](../architecture/AUTOMATION_ENGINE.md)).
5. Money as integer paise; an append-only ledger for financial events.
