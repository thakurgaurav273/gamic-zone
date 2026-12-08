# Multi-Tenancy Design

Status: **proposed**. Hierarchy: Platform → Tenant → Branch → Zone → Resource → Booking/Session → Transactions.

## 1. Model

| Entity | Notes |
|---|---|
| Tenant | The subscribing business. Slug, legal name, GSTIN (optional), default currency, time zone, status (trial/active/suspended) |
| Branch | A physical venue. Address, time zone (overrides tenant), business-day start hour (replaces hard-coded 4 am IST), GSTIN per state |
| Zone | Area inside a branch (PS lounge, snooker hall, café) |
| Resource | Bookable unit (PS5-2, Table 1, Rig 3) — today's `activity_units` |
| Membership | User ↔ tenant ↔ role (+ optional branch scope). A user can belong to several tenants |
| TenantDomain | `slug.platform.com` or verified custom domain → tenant (and optionally branch) |

Every business table gets `tenant_id uuid not null`; branch-scoped tables also `branch_id`. Platform tables
(plans, platform users) have no tenant id.

## 2. Isolation options evaluated

| Option | Isolation strength | Prisma fit | Ops cost | Verdict |
|---|---|---|---|---|
| A. App-enforced `where tenantId` everywhere | Weak — one forgotten filter leaks data | Native | Low | Not enough alone |
| B. Prisma client extension that injects `tenantId` into every query from request context | Medium — central, but raw SQL / missed models bypass it | Good (`$extends` query component) | Low | **Use** |
| C. Postgres Row-Level Security with `current_setting('app.tenant_id')` | Strong — enforced by DB even for raw SQL and bugs | Needs every request's queries inside a transaction that first runs `set_config('app.tenant_id', …, true)`; app DB role must not own tables or have BYPASSRLS | Medium | **Use as defence in depth** |
| D. Schema per tenant | Strong | Poor — migrations per schema, connection/pool explosion | High | Reject |
| E. Database per tenant | Strongest | Poor at thousands of small tenants | Highest | Only for a future enterprise tier |

**Recommendation: B + C**, plus composite foreign keys.

## 3. Mechanics

1. **Request context** (AsyncLocalStorage): `{ tenantId, branchIds?, actor, permissions }` set by middleware after
   tenant resolution + auth. Missing context on a tenant-scoped query = thrown error (fail closed).
2. **Prisma extension**: for tenant-scoped models, injects `tenantId` into `where` on reads/updates/deletes and into
   `data` on creates; rejects any caller-supplied different `tenantId`.
3. **RLS**: a `withTenant(ctx, fn)` helper wraps work in `prisma.$transaction` and first executes
   `select set_config('app.tenant_id', $1, true)`. Policies:
   `USING (tenant_id = current_setting('app.tenant_id')::uuid)` and the same `WITH CHECK`.
   The runtime role is `app_rw` (no table ownership, no BYPASSRLS); migrations run as `app_owner`.
   Workers set context per job from the job payload's tenant id (which itself came from a committed outbox row).
   `SET LOCAL`/`set_config(..., true)` is transaction-scoped, so it is safe with PgBouncer in transaction mode.
4. **Composite FKs**: child tables reference `(tenant_id, id)` of parents so a row can never point at another tenant's parent.
5. **Uniqueness per tenant**: e.g. `unique(tenant_id, slug)`, `unique(tenant_id, sku)`.
6. **Platform admin access** uses a separate role with explicit, audited "act as tenant" sessions.

## 4. Never trust client tenant ids

- Guest requests: tenant from Host header or QR token only.
- Staff requests: tenant from the JWT membership; a header `X-Tenant` is allowed only to *choose among* the user's memberships.
- Any `tenantId` in a body is ignored or rejected.

## 5. Branch-level permissions

Role grants carry an optional branch list. Services check `can(actor, 'session.end', { branchId })`.
Reports aggregate per branch; tenant-level consolidated reports require a tenant-wide permission.

## 6. Feature flags and limits

`plans` (data) → `subscriptions` → effective `entitlements` (cached per tenant in Redis).
Checks: `entitlement('branches.max')`, `entitlement('automation.runs.monthly')`. Usage counters in Postgres,
incremented via the outbox to avoid hot-row contention.

## 7. Migration from single-venue (A3) — strategy and rollback

| Step | Change | Rollback |
|---|---|---|
| 1 | Create `tenants`, `branches`, `zones`, `memberships`, `tenant_domains`; insert tenant "A3 House of Friends" + one branch | Drop new tables (no existing data touched) |
| 2 | Add nullable `tenant_id`/`branch_id` to all business tables | Drop columns |
| 3 | Backfill all rows to the A3 tenant/branch (batched, idempotent) | Columns still nullable; nothing depends on them yet |
| 4 | Set `NOT NULL`, add composite FKs and per-tenant unique indexes | Drop constraints |
| 5 | Ship Prisma extension in **log-only mode** (flag `TENANCY_ENFORCE=false`) — logs queries that would be filtered differently | Flag off |
| 6 | Enforce extension (`TENANCY_ENFORCE=true`); old `/api/*` routes run under the default tenant | Flag off |
| 7 | Enable RLS table by table (finance and customers first), with isolation tests green | `ALTER TABLE … DISABLE ROW LEVEL SECURITY` |
| 8 | Guest app resolves tenant by host; A3 gets `a3.<platform domain>` + its own domain | DNS revert |

Each step is a separate Prisma migration with a written down-migration; production backup taken before steps 3, 4 and 7.

## 8. Tests (must exist before step 6)

- Parameterised suite: for every route, a tenant-B token against tenant-A ids → 404/403, never data.
- Raw SQL check: as `app_rw` without `app.tenant_id` set → zero rows from every RLS table.
- Composite FK check: inserting a child that references another tenant's parent fails.
- Socket test: tenant-B socket cannot join tenant-A rooms.
