/**
 * Multi-tenancy, Phase 1 step 2 (docs/architecture/MULTI_TENANCY.md §7).
 *
 * Every business table now has a nullable `tenantId` (and `branchId` for branch-scoped tables). Until the request
 * context exists (later in Phase 1), the app still runs as a single venue: rows it creates are stamped with the
 * install's default tenant/branch so no new row is left without a tenant.
 *
 * Default tenant: DEFAULT_TENANT_SLUG if set; otherwise the only tenant, if exactly one exists. With several tenants
 * and no DEFAULT_TENANT_SLUG nothing is stamped (and a warning is logged) — never a guess.
 * Default branch: DEFAULT_BRANCH_SLUG (default "main"), else the tenant's oldest branch.
 *
 * Isolation (step 6): with TENANCY_MODE=enforce (the default) every query on a tenant-scoped model made inside a
 * request is limited to the request's tenant. TENANCY_MODE=log only reports rows that enforcement would hide;
 * TENANCY_MODE=off does neither. Work outside a request (cron jobs, webhooks) is not filtered: it runs per row,
 * inside runWithContext when it needs the tenant.
 */
import { Prisma, PrismaClient } from '@prisma/client';
import { currentContext } from './requestContext.js';

export const TENANT_MODELS = new Set<string>([
  'Activity', 'ActivityUnit', 'Reservation', 'WaitingQueue', 'Session',
  'MenuCategory', 'MenuItem', 'FoodOrder', 'FoodOrderItem', 'PaymentEvent',
  'InventoryCategory', 'InventoryItem', 'EquipmentAssignment', 'MaintenanceLog', 'StockTransaction',
  'Customer',
]);

export const BRANCH_MODELS = new Set<string>([
  'Activity', 'Reservation', 'WaitingQueue', 'Session', 'FoodOrder', 'InventoryItem',
]);

export type Scope = { tenantId: string; branchId: string | null };

let cached: Scope | null = null;
let lastMiss = 0;
const MISS_RETRY_MS = 60_000;

/** relation field name → target model, per model (from Prisma's generated datamodel). */
const relations = new Map<string, Map<string, string>>();
/**
 * Relation fields whose foreign key lives on the model itself (e.g. Session.activity). Writing one of these
 * (`activity: { connect }`) puts Prisma in "checked" input mode, where scalar FKs like tenantId are not accepted.
 * Nested creates of children (Activity.units) are allowed in both modes, so they don't count.
 */
const ownedRelations = new Map<string, Set<string>>();
for (const model of Prisma.dmmf.datamodel.models) {
  const objectFields = model.fields.filter((f) => f.kind === 'object');
  relations.set(model.name, new Map(objectFields.map((f) => [f.name, f.type as string])));
  ownedRelations.set(
    model.name,
    new Set(objectFields.filter((f) => (f.relationFromFields?.length ?? 0) > 0).map((f) => f.name))
  );
}

export async function resolveDefaultScope(client: PrismaClient, opts: { force?: boolean } = {}): Promise<Scope | null> {
  if (cached && !opts.force) return cached;
  if (!opts.force && Date.now() - lastMiss < MISS_RETRY_MS) return null;

  const slug = process.env.DEFAULT_TENANT_SLUG?.trim() || process.env.SEED_TENANT_SLUG?.trim();
  let tenant = slug ? await client.tenant.findUnique({ where: { slug } }) : null;
  if (!tenant && !slug) {
    // No slug configured: the venue this install started with (the oldest) stays the default once others sign up.
    tenant = await client.tenant.findFirst({ orderBy: { createdAt: 'asc' } });
  }
  if (!tenant) {
    if (slug) console.warn(`⚠️  tenancy: DEFAULT_TENANT_SLUG "${slug}" not found — new rows get no tenant`);
    lastMiss = Date.now();
    return null;
  }

  const branchSlug = process.env.DEFAULT_BRANCH_SLUG?.trim() || 'main';
  const branch =
    (await client.branch.findUnique({ where: { tenantId_slug: { tenantId: tenant.id, slug: branchSlug } } })) ??
    (await client.branch.findFirst({ where: { tenantId: tenant.id }, orderBy: { createdAt: 'asc' } }));

  cached = { tenantId: tenant.id, branchId: branch?.id ?? null };
  console.log(`🏢 Default tenant "${tenant.slug}"${branch ? `, branch "${branch.slug}"` : ''}`);
  return cached;
}

/** The default scope if it is already known (no database round trip); for code that can't await. */
export const cachedDefaultScope = (): Scope | null => cached;

/** For tests. */
export function resetDefaultScope() {
  cached = null;
  lastMiss = 0;
}

const isPlainObject = (v: unknown): v is Record<string, any> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date);

/**
 * Returns `data` with tenantId/branchId filled in where missing, recursing into nested `create`/`createMany`.
 * Never overwrites a value the caller set. Uses the relation form (`tenant: { connect }`) when the caller used
 * relation fields (Prisma's "checked" input), the scalar form otherwise.
 */
export function stampData(model: string, data: any, scope: Scope): any {
  if (Array.isArray(data)) return data.map((d) => stampData(model, d, scope));
  if (!isPlainObject(data)) return data;

  const rels = relations.get(model) ?? new Map<string, string>();
  const out: Record<string, any> = { ...data };

  // Recurse into nested writes first.
  for (const [field, target] of rels) {
    const nested = out[field];
    if (!isPlainObject(nested)) continue;
    const copy = { ...nested };
    if ('create' in copy) copy.create = stampData(target, copy.create, scope);
    if (isPlainObject(copy.createMany) && 'data' in copy.createMany) {
      copy.createMany = { ...copy.createMany, data: stampData(target, copy.createMany.data, scope) };
    }
    if (isPlainObject(copy.connectOrCreate) && 'create' in copy.connectOrCreate) {
      copy.connectOrCreate = { ...copy.connectOrCreate, create: stampData(target, copy.connectOrCreate.create, scope) };
    }
    out[field] = copy;
  }

  const checked = [...(ownedRelations.get(model) ?? [])].some((f) => f in data);
  const stamp = (scalar: 'tenantId' | 'branchId', relation: 'tenant' | 'branch', id: string | null) => {
    if (!id || out[scalar] !== undefined || out[relation] !== undefined) return;
    if (checked) out[relation] = { connect: { id } };
    else out[scalar] = id;
  };

  if (TENANT_MODELS.has(model)) stamp('tenantId', 'tenant', scope.tenantId);
  if (BRANCH_MODELS.has(model)) stamp('branchId', 'branch', scope.branchId);
  return out;
}

/** Scope for new rows: the request's tenant when there is one, else the install default. */
async function writeScope(base: PrismaClient): Promise<Scope | null> {
  const ctx = currentContext();
  if (ctx) return { tenantId: ctx.tenantId, branchId: ctx.branchId ?? (await resolveDefaultScope(base))?.branchId ?? null };
  return resolveDefaultScope(base);
}

// ─── Isolation (step 6) ───────────────────────────────────────────────────────────────────────────────

export type TenancyMode = 'off' | 'log' | 'enforce';

export function tenancyMode(): TenancyMode {
  const m = (process.env.TENANCY_MODE || 'enforce').trim().toLowerCase();
  return m === 'off' || m === 'log' ? m : 'enforce';
}

export const tenancyEnforced = () => tenancyMode() === 'enforce';

/** Operations whose `where` is limited to the request's tenant. */
export const SCOPED_OPS = new Set([
  'findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany',
  'count', 'aggregate', 'groupBy',
  'update', 'updateMany', 'upsert', 'delete', 'deleteMany',
]);

/**
 * Adds `tenantId = <tenant>` to a where clause. It goes into AND, so unique lookups keep their unique field at the
 * top level (Prisma 5 accepts extra filters next to it) and a tenantId the caller set still has to match too:
 * asking for another tenant's rows returns nothing.
 */
export function scopeWhere(where: unknown, tenantId: string): Record<string, any> {
  const base = isPlainObject(where) ? where : {};
  const and = base.AND === undefined ? [] : Array.isArray(base.AND) ? base.AND : [base.AND];
  return { ...base, AND: [...and, { tenantId }] };
}

/** Limits `args.where` to `tenantId` when enforcement applies to this model and operation. Mutates `args`. */
export function restrictToTenant(model: string, operation: string, args: Record<string, any>, tenantId: string | null, mode: TenancyMode) {
  if (!tenantId || mode !== 'enforce' || !TENANT_MODELS.has(model) || !SCOPED_OPS.has(operation)) return args;
  args.where = scopeWhere(args.where, tenantId);
  return args;
}

// ─── Log-only isolation check (step 5) ───────────────────────────────────────────────────────────────
// TENANCY_MODE=log: after each read/write of a tenant-scoped model inside a request, report rows that
// belong to another tenant — i.e. what enforcement (step 6) would have hidden. TENANCY_MODE=off disables it.

const READ_OPS = new Set([
  'findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany', 'update', 'upsert', 'delete',
]);
const REPORT_EVERY_MS = 60_000;
const reported = new Map<string, number>();

/** Tenant ids in a query result that differ from `tenantId` (only rows that include a tenantId column). */
export function foreignTenantIds(result: unknown, tenantId: string): string[] {
  const rows = Array.isArray(result) ? result : result ? [result] : [];
  const out = new Set<string>();
  for (const row of rows) {
    const t = (row as any)?.tenantId;
    if (typeof t === 'string' && t !== tenantId) out.add(t);
  }
  return [...out];
}

function reportCrossTenant(model: string, operation: string, foreign: string[]) {
  const key = `${model}.${operation}`;
  const last = reported.get(key) ?? 0;
  if (Date.now() - last < REPORT_EVERY_MS) return;
  reported.set(key, Date.now());
  const ctx = currentContext();
  console.warn(
    `⚠️  tenancy[log]: ${key} returned rows of tenant(s) ${foreign.join(', ')} ` +
      `inside a request for tenant ${ctx?.tenantId} (${ctx?.source}, ${ctx?.path ?? '?'}). ` +
      'Enforcement would hide these rows.'
  );
}

/**
 * Prisma client extension:
 * - stamps tenant/branch on create/createMany/upsert of tenant-scoped models (request tenant, else default);
 * - in enforce mode, limits reads, updates and deletes inside a request to the request's tenant;
 * - in log mode, reports cross-tenant rows returned inside a request.
 */
export const tenancyExtension = (base: PrismaClient) =>
  Prisma.defineExtension({
    name: 'tenancy',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!TENANT_MODELS.has(model)) return query(args);

          const a = (args ?? {}) as any;
          if (operation === 'create' || operation === 'createMany' || operation === 'upsert') {
            const scope = await writeScope(base);
            if (scope) {
              if (operation === 'upsert') a.create = stampData(model, a.create, scope);
              else a.data = stampData(model, a.data, scope);
            }
          }

          const ctx = currentContext();
          const mode = tenancyMode();
          restrictToTenant(model, operation, a, ctx?.tenantId ?? null, mode);

          const result = await query(a);

          if (ctx && mode === 'log' && READ_OPS.has(operation)) {
            const foreign = foreignTenantIds(result, ctx.tenantId);
            if (foreign.length) reportCrossTenant(model, operation, foreign);
          }
          return result;
        },
      },
    },
  });
