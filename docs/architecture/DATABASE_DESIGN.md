# Database Design (target)

Status: **proposed**. Current schema (exists): `backend/prisma/schema.prisma`, 16 tables, see
[BASELINE_AUDIT.md](../implementation/BASELINE_AUDIT.md). Conventions below apply to all new work.

## 1. Conventions

- UUID v7 primary keys (time-ordered; better index locality than v4). Existing v4 ids stay valid.
- `tenant_id` on every business row; `branch_id` where operational; composite FKs `(tenant_id, id)`.
- **Money**: `bigint` minor units (paise) + `currency char(3)`; never float. Migration converts existing `Float` amounts ×100.
- **Time**: `timestamptz` everywhere; branch time zone used for business-day and peak-hour logic.
- **Enums**: Postgres enums or `CHECK` constraints for closed sets (booking status, ledger entry type);
  configurable sets (resource types, venue categories) are tables.
- Soft delete (`archived_at`) for catalog data; **no deletes** for financial data.
- `created_by`, `updated_by` actor ids on mutable business rows; full history in `audit_log`.

## 2. Core entities (new or reshaped)

| Table | Key columns | Replaces / notes |
|---|---|---|
| tenants, branches, zones, tenant_domains, memberships, roles, role_permissions | see MULTI_TENANCY | new |
| resource_types | tenant_id, key, name, default_capacity, capabilities jsonb (lockable, pausable…) | new; seeds: pc, ps5, xbox, vr, sim, snooker, pool, bowling, arcade, room |
| resources | tenant_id, branch_id, zone_id, resource_type_id, name, code, capacity, status, operational_status, hardware_binding_id | `activity_units` |
| services (offerings) | tenant_id, name, resource_type_id, booking_rules jsonb, pricing_plan_id, enabled | `activities` |
| pricing_plans, price_rules | rule: kind (base/peak/weekend/happy_hour/group/member/promo), conditions jsonb, effect jsonb, priority, valid_from/to | `activities.baseRate/peakMultiplier` |
| customers | tenant_id, phone_e164, name, email, marketing_consent, created_via | new; today only name/phone copied on rows |
| bookings | tenant_id, branch_id, resource_id, customer_id, window tstzrange, status, hold_expires_at, price_snapshot jsonb, access_token_hash | `reservations` |
| sessions | tenant_id, booking_id, resource_id, started_at, planned_end_at, ended_at, status, paused_ms, price_snapshot jsonb | `sessions` (pause history moves to session_events) |
| session_events | session_id, type (start/pause/resume/extend/end), at, actor, payload | `pauseHistory` json |
| queue_entries | tenant_id, branch_id, service_id, customer_id, status, joined_at | `waiting_queue` (position derived by `joined_at`) |
| orders, order_items, menus, menu_items, item_variants, modifiers | tenant_id, branch_id, table/resource ref, session_id | `food_orders`, `menu_*` |
| payment_attempts | tenant_id, entity_type, entity_id, provider, provider_order_id unique, amount, status, idempotency_key unique | new — fixes S1/S2 |
| provider_events | provider, provider_event_id unique, raw_body, signature_ok, processed_at | `payment_events` |
| ledger_entries | tenant_id, branch_id, entry_type, amount (signed), account (revenue/session, revenue/fnb, cash, gateway_clearing, tax_payable, discount, refund…), source_type/id, reverses_entry_id, created_at | new, append-only |
| shifts, cash_drawers, cash_counts | opened_by, opening_float, expected, counted, difference | new |
| expenses, vendors, purchase_records | | new |
| invoices | tenant_id, branch_id, number (per-branch series), gstin, lines jsonb, tax breakdown | new |
| inventory_* | add tenant_id/branch_id; stock_movements append-only | existing tables |
| automation_rules, automation_runs, outbox_events | | new |
| notification_templates, deliveries | | new |
| qr_codes | tenant_id, branch_id, kind (venue/branch/zone/station/table/event), target_id, token_hash, revoked_at | new |
| plans, subscriptions, usage_counters, audit_log | platform level | new |

## 3. Integrity guarantees

- **No double booking**: `EXCLUDE USING gist (resource_id WITH =, window WITH &&) WHERE (status IN ('held','confirmed','active'))`
  (needs `btree_gist`). Prisma cannot express it → raw SQL in the migration.
- **One active session per resource**: partial unique index on `sessions(resource_id) WHERE status IN ('active','paused')`.
- **Payment idempotency**: unique `provider_order_id`, unique `provider_event_id`, unique `idempotency_key`.
- **Ledger immutability**: `app_rw` has `INSERT, SELECT` only on `ledger_entries`; a trigger rejects UPDATE/DELETE.
- **Invoice numbering**: per-branch sequence row locked `FOR UPDATE`, gap-free series as GST requires.

## 4. Ledger (double-entry-lite)

Every money event posts balanced entries in one transaction, e.g. a ₹236 session paid by UPI with 18% GST:

| account | amount (paise) |
|---|---|
| gateway_clearing | +23600 |
| revenue.session | −20000 |
| tax.gst_payable | −3600 |

Refunds/corrections post **reversing** entries referencing the original. Reports read the ledger, so revenue reports
reconcile by construction; gateway settlements are matched against `gateway_clearing`.

## 5. Indexing

Composite indexes lead with `tenant_id` (and `branch_id`) for every list query; time-range queries use
`(tenant_id, branch_id, created_at desc)`; the booking exclusion constraint doubles as the availability index.

## 6. Migrations

- Prisma Migrate for schema; raw SQL blocks inside migrations for RLS, exclusion constraints, triggers, grants.
- Every migration reviewed for: locks on large tables (add columns nullable, backfill in batches, then constrain),
  down-migration written, backup before destructive steps.
- Baseline: `npm run db:baseline --workspace=backend` generates `0_init` + raw-SQL guards (`prisma/sql/`).
  Raw SQL objects Prisma can't model (partial indexes, exclusion constraints, RLS) must be re-checked in every
  generated migration so Prisma doesn't drop them.
