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

/**
 * Resolves the tenant for every API request and runs the rest of the request inside that context.
 * Site hostname comes from Origin (the venue's site calls the API cross-origin), else Host.
 * Never fails the request: with no decidable tenant the request runs without context (logged in log-only mode).
 */
export const tenantContext = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const hostname = hostnameOf(req.headers.origin as string) ?? hostnameOf(req.headers.host);
    const [staff, domainTenant, defaultScope] = await Promise.all([
      resolveStaffUser(req),
      tenantForHostname(hostname),
      resolveDefaultScope(basePrisma),
    ]);
    const memberships = staff
      ? await basePrisma.membership.findMany({ where: { userId: staff.id }, select: { tenantId: true } })
      : [];
    const requested = req.headers['x-tenant'];

    const chosen = chooseTenant({
      memberships,
      requestedTenantId: typeof requested === 'string' ? requested : null,
      domainTenant,
      defaultScope,
    });

    if (!chosen) {
      next();
      return;
    }
    runWithContext({ ...chosen, userId: staff?.id, path: req.path }, () => next());
  } catch (error) {
    next(error);
  }
};
