# System Architecture (target)

Status: **proposed** (Phase 0). Nothing in this document is implemented yet unless marked "exists".

## 1. Decision: modular monolith

One deployable backend (Node 20, TypeScript, Express — exists), split into domain modules with explicit
boundaries, plus separate worker processes from the same codebase. No microservices: one developer, one database,
and the hard problems (consistency of bookings, payments, ledger) are easier inside one transaction boundary.

```
                ┌──────────────────────────── Clients ────────────────────────────┐
                │ Guest web (QR, PWA)   Venue console (owner/staff/kitchen)   Platform admin │
                └───────────────┬──────────────────────┬──────────────────────┬─────┘
                                │ HTTPS (tenant by host)│ HTTPS (JWT + tenant)  │ HTTPS (platform role)
                          ┌─────▼──────────────────────▼──────────────────────▼─────┐
                          │ API process (Express)                                   │
                          │  tenant resolver → auth → rate limit → validation       │
                          │  /api/v2/...  modules:                                  │
                          │   identity · tenancy · catalog(resources, pricing)      │
                          │   booking · session · queue · commerce(menu, orders)    │
                          │   payments · finance(ledger) · crm · inventory          │
                          │   automation · notifications · reporting · platform     │
                          │  Socket.io gateway (per-tenant rooms)                   │
                          └──┬───────────────┬──────────────┬──────────────┬────────┘
                             │ Prisma (RLS)  │ outbox rows  │ Redis        │ provider adapters
                     ┌───────▼──────┐  ┌─────▼─────┐  ┌─────▼─────┐  ┌─────▼─────────────┐
                     │ PostgreSQL 16│  │ Workers   │  │ Redis 7   │  │ Razorpay · WhatsApp│
                     │ (system of   │  │ BullMQ    │◄─┤ queues,   │  │ SMS · email · S3  │
                     │  record)     │  │ consumers │  │ locks,    │  │ hardware agents   │
                     └──────────────┘  └───────────┘  │ pub/sub   │  └───────────────────┘
                                                      └───────────┘
```

## 2. Module boundaries

Each module = `src/modules/<name>/{routes,service,repo,events,types}.ts`. Rules:
- Routes call **services**; services own transactions; repos are the only Prisma callers.
- Modules talk to each other through service interfaces or **domain events**, never each other's tables.
- Cross-module side effects (notify, ledger post, queue advance) happen via the **outbox** → worker.

| Module | Owns (tables) | Publishes events |
|---|---|---|
| identity | users, credentials, refresh_sessions | user.created |
| tenancy | tenants, branches, zones, tenant_domains, memberships, roles, feature_flags | tenant.created, branch.created |
| catalog | resource_types, resources, services(offerings), price_rules | resource.status_changed |
| booking | bookings, booking_holds | booking.created/confirmed/expired/cancelled |
| session | sessions, session_events (pause/resume/extend) | session.started/paused/extended/ended |
| queue | queue_entries | queue.joined/advanced |
| commerce | menus, menu_items, variants, orders, order_items | order.placed/status_changed |
| payments | payment_attempts, provider_events | payment.captured/failed/refunded |
| finance | ledger_entries, cash_drawers, shifts, expenses, vendors, invoices | shift.closed, discrepancy.detected |
| crm | customers, customer_consents, memberships, wallets, loyalty | customer.created |
| inventory | items, stock_movements, assignments, maintenance | stock.low |
| automation | automation_rules, automation_runs | — |
| notifications | notification_templates, deliveries | — |
| platform | plans, subscriptions, usage_counters, audit_log | tenant.suspended |

## 3. API versioning

- New tenant-aware API at `/api/v2`. Existing `/api/*` routes keep working during migration in
  **single-tenant compatibility mode** (tenant resolved to the default tenant) and are removed after the frontend moves.
- OpenAPI generated from Zod schemas; typed client generated for the frontend (replaces the 679-line hand client).

## 4. Authentication

| Actor | Mechanism |
|---|---|
| Staff/owner | Email or username + password (argon2id), short-lived access JWT (15 min) + rotating refresh token in httpOnly SameSite cookie; optional TOTP 2FA; session table for revocation |
| Guest | No account. A **booking access token** (random, 128-bit, hashed in DB) issued when a booking/order is created, scoped to that booking; optional phone OTP to view history |
| Platform admin | Separate app and role, 2FA mandatory |
| Hardware agent | Per-device credential, rotated, allow-listed commands |

Authorisation = permission strings (`booking.create`, `finance.read`, `session.end.any`) granted by roles,
scoped by tenant and optionally branch. Checked in services, not only routes.

## 5. Tenant resolution

Order: (1) authenticated staff → `tenantId` from JWT membership; (2) guest → `Host` header looked up in
`tenant_domains` (subdomain or verified custom domain) or a QR token → tenant/branch/resource;
(3) never from request body/query. Details in [MULTI_TENANCY.md](MULTI_TENANCY.md).

## 6. Events, jobs and real time

- **Transactional outbox**: services write `outbox_events` in the same DB transaction as the state change;
  a relay publishes to BullMQ. Guarantees no event without a commit and no commit without an event.
- **BullMQ** (on the existing Redis) replaces node-cron: repeatable jobs run once cluster-wide; every handler is
  idempotent (keyed by event id). See [AUTOMATION_ENGINE.md](AUTOMATION_ENGINE.md).
- **Socket.io**: rooms named `t:{tenantId}:b:{branchId}`, `t:{tenantId}:booking:{id}`; joins authorised server-side;
  typed event catalogue shared with the frontend. Timers are computed from DB timestamps, so a restart never loses time.

## 7. Error handling & logging

- Typed domain errors → HTTP mapping in one place (exists in rudimentary form for Prisma errors).
- Structured JSON logs (pino) with request id, tenant id, actor id; PII redaction.
- Error tracking (Sentry or self-hosted GlitchTip) — needs an account/DSN (credential required).
- Health: `/health/live`, `/health/ready` (DB, Redis, queue lag).

## 8. Deployment

- Today (exists): Docker Compose dev/prod; Render config for API.
- Target: one container image, two process types (`api`, `worker`); managed Postgres with PITR backups; managed Redis;
  object storage (S3-compatible) for logos/receipts; CDN for the guest app; wildcard TLS for `*.platform` and
  on-demand TLS for custom domains (Caddy or a managed edge). Migrations run as a release step (`prisma migrate deploy`).
- Backups: daily snapshots + point-in-time recovery; quarterly restore drill.

## 9. Key trade-offs

| Decision | Chosen | Alternative | Why |
|---|---|---|---|
| Architecture | Modular monolith | Microservices | Team size, transactional consistency |
| Tenancy | Shared schema + tenant_id + RLS | Schema/DB per tenant | Thousands of small tenants; Prisma migrations stay single-track |
| Jobs | BullMQ + outbox | Keep node-cron / Temporal | Redis already present; Temporal is heavy for now |
| Money | Integer paise + ledger | Floats on rows | Exactness, auditability |
| Framework | Keep Express | NestJS | Avoid a rewrite; impose structure via modules |
