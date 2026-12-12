import { Router } from 'express';
import { basePrisma } from '../config/database.js';
import { currentContext } from '../lib/requestContext.js';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

/**
 * Venue info.
 *   GET   /api/venue          the venue this request is for (domain, ?v= link, staff sign-in or the default)
 *   PATCH /api/venue          an admin renames their venue or sets its address
 *   GET   /api/venues?q=      public list of venues, for the player app's "where are you playing?" picker
 */
const router = Router();

async function mainBranch(tenantId: string) {
  return basePrisma.branch.findFirst({
    where: { tenantId, status: 'active' },
    orderBy: { createdAt: 'asc' },
    select: { id: true, address: true },
  });
}

router.get('/', async (_req, res, next) => {
  try {
    const ctx = currentContext();
    const tenant = ctx
      ? await basePrisma.tenant.findUnique({
          where: { id: ctx.tenantId },
          select: { id: true, name: true, slug: true, timezone: true, currency: true, status: true },
        })
      : null;
    if (!tenant || tenant.status === 'suspended') {
      res.status(404).json({ error: 'This venue is not on Joyrack.' });
      return;
    }
    const branch = await mainBranch(tenant.id);
    res.set('Cache-Control', 'private, max-age=60');
    res.json({
      name: tenant.name,
      slug: tenant.slug,
      timezone: tenant.timezone,
      currency: tenant.currency,
      address: branch?.address ?? null,
      branchId: branch?.id ?? null,
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const ctx = currentContext();
    if (!ctx || ctx.source !== 'membership') throw new AppError('Choose a venue first.', 403);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().replace(/\s+/g, ' ').slice(0, 80) : undefined;
    const address = typeof req.body?.address === 'string' ? req.body.address.trim().slice(0, 200) : undefined;
    if (name !== undefined && name.length < 2) throw new AppError('Enter your venue’s name.', 400);

    const tenant = name !== undefined
      ? await basePrisma.tenant.update({ where: { id: ctx.tenantId }, data: { name }, select: { name: true, slug: true } })
      : await basePrisma.tenant.findUniqueOrThrow({ where: { id: ctx.tenantId }, select: { name: true, slug: true } });
    const branch = await mainBranch(ctx.tenantId);
    if (address !== undefined && branch) {
      await basePrisma.branch.update({ where: { id: branch.id }, data: { address: address || null } });
    }
    res.json({ name: tenant.name, slug: tenant.slug, address: address !== undefined ? address || null : branch?.address ?? null });
  } catch (error) {
    next(error);
  }
});

export const venuesListRouter = Router();

venuesListRouter.get('/', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
    const tenants = await basePrisma.tenant.findMany({
      where: {
        status: { not: 'suspended' },
        // Only venues that can actually be booked: at least one station.
        activities: { some: { enabled: true, units: { some: {} } } },
        ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { branches: { some: { address: { contains: q, mode: 'insensitive' } } } }] } : {}),
      },
      select: { name: true, slug: true, branches: { where: { status: 'active' }, orderBy: { createdAt: 'asc' }, take: 1, select: { address: true } } },
      orderBy: { name: 'asc' },
      take: 100,
    });
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ venues: tenants.map((t) => ({ name: t.name, slug: t.slug, address: t.branches[0]?.address ?? null })) });
  } catch (error) {
    next(error);
  }
});

export default router;
