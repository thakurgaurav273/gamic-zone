import { Request, Response, NextFunction } from 'express';
import { basePrisma } from '../config/database.js';
import { resolveDefaultScope } from '../lib/tenancy.js';
import { chooseTenant, hostnameOf, runWithContext } from '../lib/requestContext.js';
import { resolveStaffUser } from './auth.js';

const DOMAIN_TTL_MS = 60_000;
const domainCache = new Map<string, { at: number; value: { tenantId: string; branchId: string | null } | null }>();

async function tenantForHostname(hostname: string | null) {
  if (!hostname) return null;
  const hit = domainCache.get(hostname);
  if (hit && Date.now() - hit.at < DOMAIN_TTL_MS) return hit.value;
  const row = await basePrisma.tenantDomain.findUnique({
    where: { hostname },
    select: { tenantId: true, branchId: true, verifiedAt: true },
  });
  const value = row?.verifiedAt ? { tenantId: row.tenantId, branchId: row.branchId } : null;
  domainCache.set(hostname, { at: Date.now(), value });
  return value;
}

const venueCache = new Map<string, { at: number; value: { tenantId: string; branchId: string | null } | null }>();

/** Venue picked by slug in the player app (`?v=<slug>` → X-Venue header). Public data, so a plain lookup. */
export async function tenantForVenueSlug(slug: string | null) {
  if (!slug || !/^[a-z0-9-]{1,63}$/.test(slug)) return null;
  const hit = venueCache.get(slug);
  if (hit && Date.now() - hit.at < DOMAIN_TTL_MS) return hit.value;
  const tenant = await basePrisma.tenant.findUnique({ where: { slug }, select: { id: true, status: true } });
  let value: { tenantId: string; branchId: string | null } | null = null;
  if (tenant && tenant.status !== 'suspended') {
    const branch = await basePrisma.branch.findFirst({
      where: { tenantId: tenant.id, status: 'active' },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    value = { tenantId: tenant.id, branchId: branch?.id ?? null };
  }
  venueCache.set(slug, { at: Date.now(), value });
  return value;
}

/**
 * Resolves the tenant for every API request and runs the rest of the request inside that context.
 * Site hostname comes from Origin (the venue's site calls the API cross-origin), else Host.
 * Never fails the request: with no decidable tenant the request runs without context (logged in log-only mode).
 */
export const tenantContext = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const hostname = hostnameOf(req.headers.origin as string) ?? hostnameOf(req.headers.host);
    const venueHeader = req.headers['x-venue'];
    const venueSlug = typeof venueHeader === 'string' ? venueHeader.trim().toLowerCase() : null;
    const [staff, hostTenant, venueTenant, defaultScope] = await Promise.all([
      resolveStaffUser(req),
      tenantForHostname(hostname),
      tenantForVenueSlug(venueSlug),
      resolveDefaultScope(basePrisma),
    ]);
    // A venue's own domain wins; otherwise the venue the player app picked; otherwise the install default.
    const domainTenant = hostTenant ?? venueTenant;
    const memberships = staff
      ? await basePrisma.membership.findMany({
          where: { userId: staff.id },
          select: { tenantId: true },
          orderBy: { createdAt: 'asc' },
        })
      : [];
    const requested = req.headers['x-tenant'];

    let chosen = chooseTenant({
      memberships,
      requestedTenantId: typeof requested === 'string' ? requested : null,
      domainTenant,
      defaultScope,
    });
    // Staff in several venues with nothing choosing one: their first venue, never "no tenant" (which isn't filtered).
    if (!chosen && memberships.length > 0) {
      chosen = { tenantId: memberships[0].tenantId, branchId: null, source: 'membership' };
    }

    if (!chosen) {
      next();
      return;
    }
    runWithContext({ ...chosen, userId: staff?.id, path: req.path }, () => next());
  } catch (error) {
    next(error);
  }
};
