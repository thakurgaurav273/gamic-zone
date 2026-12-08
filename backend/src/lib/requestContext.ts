/**
 * Per-request tenant context (Phase 1, step 5 — docs/architecture/MULTI_TENANCY.md §3–4).
 * Set by middleware/tenantContext.ts; read by the Prisma tenancy extension.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

export type TenantSource = 'membership' | 'domain' | 'default';

export interface RequestContext {
  tenantId: string;
  branchId: string | null;
  source: TenantSource;
  userId?: string;
  path?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

export const runWithContext = <T>(ctx: RequestContext, fn: () => T): T => storage.run(ctx, fn);
export const currentContext = (): RequestContext | undefined => storage.getStore();

/** Lower-case hostname without port from a Host value or an Origin/Referer URL. */
export function hostnameOf(value: string | undefined | null): string | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (!v) return null;
  try {
    if (v.includes('://')) return new URL(v).hostname || null;
    return new URL(`http://${v}`).hostname || null;
  } catch {
    return null;
  }
}

export interface Candidates {
  /** Tenant ids the authenticated staff user belongs to (empty for guests). */
  memberships: { tenantId: string }[];
  /** Tenant explicitly chosen by a staff user (X-Tenant header), if any. */
  requestedTenantId?: string | null;
  /** Tenant mapped from the site's hostname, if any. */
  domainTenant?: { tenantId: string; branchId: string | null } | null;
  /** The install's default (single-venue mode), if any. */
  defaultScope?: { tenantId: string; branchId: string | null } | null;
}

/**
 * Decide the request's tenant. Client-supplied ids are only used to *choose among* the user's memberships.
 * Returns null when it can't decide safely (e.g. staff in several tenants with nothing selecting one).
 */
export function chooseTenant(c: Candidates): Pick<RequestContext, 'tenantId' | 'branchId' | 'source'> | null {
  const memberOf = new Set(c.memberships.map((m) => m.tenantId));

  if (memberOf.size > 0) {
    const pick = (tenantId: string) => ({
      tenantId,
      branchId: c.domainTenant?.tenantId === tenantId ? c.domainTenant.branchId : null,
      source: 'membership' as const,
    });
    if (c.requestedTenantId && memberOf.has(c.requestedTenantId)) return pick(c.requestedTenantId);
    if (c.domainTenant && memberOf.has(c.domainTenant.tenantId)) return pick(c.domainTenant.tenantId);
    if (memberOf.size === 1) return pick([...memberOf][0]);
    return null;
  }

  if (c.domainTenant) return { ...c.domainTenant, source: 'domain' };
  if (c.defaultScope) return { ...c.defaultScope, source: 'default' };
  return null;
}
