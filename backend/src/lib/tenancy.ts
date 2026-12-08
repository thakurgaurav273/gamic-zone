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
 * Reads are NOT filtered yet; that is step 5/6 (log-only, then enforced).
 */
import { Prisma, PrismaClient } from '@prisma/client';

export const TENANT_MODELS = new Set<string>([
  'Activity', 'ActivityUnit', 'Reservation', 'WaitingQueue', 'Session',
  'MenuCategory', 'MenuItem', 'FoodOrder', 'FoodOrderItem', 'PaymentEvent',
  'InventoryCategory', 'InventoryItem', 'EquipmentAssignment', 'MaintenanceLog', 'StockTransaction',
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

  const slug = process.env.DEFAULT_TENANT_SLUG?.trim();
  let tenant = slug ? await client.tenant.findUnique({ where: { slug } }) : null;
  if (!tenant && !slug) {
    const tenants = await client.tenant.findMany({ take: 2, orderBy: { createdAt: 'asc' } });
    if (tenants.length === 1) tenant = tenants[0];
    else if (tenants.length > 1) console.warn('⚠️  tenancy: several tenants and no DEFAULT_TENANT_SLUG — new rows get no tenant');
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

/** Prisma client extension: stamps the default scope on create/createMany/upsert of tenant-scoped models. */
export const tenancyExtension = (base: PrismaClient) =>
  Prisma.defineExtension({
    name: 'tenancy-default-scope',
    query: {
      $allModels: {
        async create({ model, args, query }) {
          const scope = TENANT_MODELS.has(model) ? await resolveDefaultScope(base) : null;
          if (scope) args.data = stampData(model, args.data, scope);
          return query(args);
        },
        async createMany({ model, args, query }) {
          const scope = TENANT_MODELS.has(model) ? await resolveDefaultScope(base) : null;
          if (scope) args.data = stampData(model, args.data, scope);
          return query(args);
        },
        async upsert({ model, args, query }) {
          const scope = TENANT_MODELS.has(model) ? await resolveDefaultScope(base) : null;
          if (scope) args.create = stampData(model, args.create, scope);
          return query(args);
        },
      },
    },
  });
