import { Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { AuthRequest, resolveStaffUser } from './auth.js';
import { GUEST_TOKEN_HEADER, guestTokensMatch, parseGuestTokens } from '../lib/guestAccess.js';
import { isUuid } from '../types/domain.js';
import { resolveCustomer } from './customerAuth.js';
import { normalizePhone } from '../lib/phone.js';

type HashLoader = (id: string) => Promise<string | null | undefined>;
type OwnerLoader = (id: string) => Promise<{ phone: string; tenantId: string | null; customerId: string | null } | null>;

/** Owner (phone + tenant) per hash loader, so a signed-in customer can act on their own bookings. */
const OWNER_LOADERS = new Map<HashLoader, OwnerLoader>();

/**
 * Lets the request through for admin/staff, or for the guest who holds the booking's token.
 * Responds 404 for unknown ids and 403 otherwise (403, not 401: the frontend clears staff
 * logins on 401).
 */
export const staffOrGuest = (
  loadHash: HashLoader,
  getId: (req: AuthRequest) => unknown = (req) => req.params.id
) =>
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const staff = await resolveStaffUser(req);
      if (staff && (staff.role === 'admin' || staff.role === 'staff')) {
        req.user = staff;
        next();
        return;
      }

      const id = getId(req);
      if (!isUuid(id)) {
        res.status(404).json({ error: 'Not found' });
        return;
      }

      const tokens = parseGuestTokens(req.headers[GUEST_TOKEN_HEADER]);
      const storedHash = await loadHash(id);
      if (storedHash === undefined) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      if (guestTokensMatch(storedHash, tokens)) {
        next();
        return;
      }

      // Signed in as the customer who made it, or with the (proven) phone number it was made with, on any device.
      const loadOwner = OWNER_LOADERS.get(loadHash);
      if (loadOwner) {
        const customer = await resolveCustomer(req);
        if (customer) {
          const owner = await loadOwner(id);
          const sameVenue = owner && (!owner.tenantId || owner.tenantId === customer.tenantId);
          const isTheirs =
            owner &&
            ((owner.customerId && owner.customerId === customer.customerId) ||
              (customer.phone && normalizePhone(owner.phone) === customer.phone));
          if (sameVenue && isTheirs) {
            next();
            return;
          }
        }
      }

      res.status(403).json({
        error: 'This booking was made on another device. Please ask staff at the counter for help.',
      });
    } catch (error) {
      next(error);
    }
  };

/** Hash loaders: `undefined` = record missing, `null` = record has no token (staff-only). */
export const sessionTokenHash: HashLoader = async (id) => {
  const row = await prisma.session.findUnique({ where: { id }, select: { accessTokenHash: true } });
  return row ? row.accessTokenHash : undefined;
};

export const reservationTokenHash: HashLoader = async (id) => {
  const row = await prisma.reservation.findUnique({ where: { id }, select: { accessTokenHash: true } });
  return row ? row.accessTokenHash : undefined;
};

export const orderTokenHash: HashLoader = async (id) => {
  const row = await prisma.foodOrder.findUnique({ where: { id }, select: { accessTokenHash: true } });
  return row ? row.accessTokenHash : undefined;
};

/** For payment endpoints whose body names the entity: `{ type: 'reservation' | 'session' | 'order', entityId }`. */
export const paymentEntityAccess = (req: AuthRequest) => {
  const loaders: Record<string, HashLoader> = {
    reservation: reservationTokenHash,
    session: sessionTokenHash,
    order: orderTokenHash,
  };
  const loader = loaders[String(req.body?.type)];
  return staffOrGuest(loader ?? (async () => undefined), (r) => r.body?.entityId);
};

OWNER_LOADERS.set(sessionTokenHash, async (id) =>
  prisma.session.findUnique({ where: { id }, select: { customerPhone: true, tenantId: true, customerId: true } })
    .then((r) => (r ? { phone: r.customerPhone, tenantId: r.tenantId, customerId: r.customerId } : null)));
OWNER_LOADERS.set(reservationTokenHash, async (id) =>
  prisma.reservation.findUnique({ where: { id }, select: { customerPhone: true, tenantId: true, customerId: true } })
    .then((r) => (r ? { phone: r.customerPhone, tenantId: r.tenantId, customerId: r.customerId } : null)));
OWNER_LOADERS.set(orderTokenHash, async (id) =>
  prisma.foodOrder.findUnique({ where: { id }, select: { customerPhone: true, tenantId: true, customerId: true } })
    .then((r) => (r ? { phone: r.customerPhone, tenantId: r.tenantId, customerId: r.customerId } : null)));
