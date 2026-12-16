import type { Request, Response, NextFunction } from 'express';
import { basePrisma } from '../config/database.js';
import { currentContext, runWithContext } from '../lib/requestContext.js';
import { isUuid } from '../types/domain.js';
import { GUEST_TOKEN_HEADER, guestTokensMatch, parseGuestTokens } from '../lib/guestAccess.js';
import { customerTokenTenant } from './customerAuth.js';

type Model = 'session' | 'reservation' | 'foodOrder';

/**
 * A booking belongs to one venue, but players open it by its id from anywhere: their saved bookings list, an
 * email link, another venue's page. For players (not staff), run the request as the booking's own venue, so
 * venue isolation doesn't answer "not found" for their own booking. Staff stay inside their venue.
 * Only callers who show they are that player follow the booking: they hold its guest token, or are signed in at
 * the booking's venue. Anyone else stays in their own venue, where isolation answers "not found" (an id alone
 * never opens another venue's booking). Guest access checks (booking tokens) still apply on top.
 */
export const followBookingVenue =
  (model: Model) =>
  async (req: Request, _res: Response, next: NextFunction, id: string): Promise<void> => {
    try {
      const ctx = currentContext();
      if (!isUuid(id) || ctx?.source === 'membership') return next();
      const select = { tenantId: true, branchId: true, accessTokenHash: true } as const;
      const row =
        model === 'session'
          ? await basePrisma.session.findUnique({ where: { id }, select })
          : model === 'reservation'
            ? await basePrisma.reservation.findUnique({ where: { id }, select })
            : await basePrisma.foodOrder.findUnique({ where: { id }, select });
      if (!row?.tenantId || row.tenantId === ctx?.tenantId) return next();
      const holdsToken = guestTokensMatch(row.accessTokenHash, parseGuestTokens(req.headers[GUEST_TOKEN_HEADER]));
      if (!holdsToken && customerTokenTenant(req) !== row.tenantId) return next();
      runWithContext({ tenantId: row.tenantId, branchId: row.branchId ?? null, source: 'domain', path: req.path }, () => next());
    } catch (error) {
      next(error);
    }
  };
