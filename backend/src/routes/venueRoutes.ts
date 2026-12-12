import { Router } from 'express';
import { basePrisma } from '../config/database.js';
import { currentContext } from '../lib/requestContext.js';

const router = Router();

/** GET /api/venue — the venue this request is for (from its domain, ?v= link, staff sign-in or the default). */
router.get('/', async (_req, res, next) => {
  try {
    const ctx = currentContext();
    const tenant = ctx
      ? await basePrisma.tenant.findUnique({
          where: { id: ctx.tenantId },
          select: { name: true, slug: true, timezone: true, currency: true, status: true },
        })
      : null;
    if (!tenant || tenant.status === 'suspended') {
      res.status(404).json({ error: 'This venue is not on Joyrack.' });
      return;
    }
    res.set('Cache-Control', 'private, max-age=300');
    res.json({ name: tenant.name, slug: tenant.slug, timezone: tenant.timezone, currency: tenant.currency });
  } catch (error) {
    next(error);
  }
});

export default router;
