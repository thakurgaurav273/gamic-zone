import { Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { AppError } from '../middleware/errorHandler.js';
import { CustomerRequest, requestTenantId, signCustomerToken } from '../middleware/customerAuth.js';
import { normalizePhone, maskPhone } from '../lib/phone.js';
import { requestOtp, verifyOtp } from '../lib/otp.js';

async function tenantOrThrow(): Promise<string> {
  const tenantId = await requestTenantId();
  if (!tenantId) throw new AppError('This venue is not set up yet.', 503);
  return tenantId;
}

const publicCustomer = (c: { id: string; phone: string; name: string | null }) => ({ id: c.id, phone: c.phone, name: c.name });

/** POST /api/customer/auth/request-otp { phone } */
export const requestCode = async (req: CustomerRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const phone = normalizePhone(req.body?.phone);
    if (!phone) throw new AppError('Enter a valid 10-digit mobile number.', 400);
    const tenantId = await tenantOrThrow();
    const result = await requestOtp(tenantId, phone);
    res.json({ sent: true, phone: maskPhone(phone), ...result });
  } catch (error) {
    next(error);
  }
};

/** POST /api/customer/auth/verify-otp { phone, code, name? } -> { token, customer } */
export const verifyCode = async (req: CustomerRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const phone = normalizePhone(req.body?.phone);
    if (!phone) throw new AppError('Enter a valid 10-digit mobile number.', 400);
    const code = String(req.body?.code ?? '').replace(/\D/g, '');
    if (code.length !== 6) throw new AppError('Enter the 6-digit code.', 400);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 60) : '';

    const tenantId = await tenantOrThrow();
    await verifyOtp(tenantId, phone, code);

    const customer = await prisma.customer.upsert({
      where: { tenantId_phone: { tenantId, phone } },
      create: { tenantId, phone, name: name || null, lastLoginAt: new Date() },
      update: { lastLoginAt: new Date(), ...(name ? { name } : {}) },
    });

    // First sign-in without a name: borrow the name from their latest booking.
    let finalName = customer.name;
    if (!finalName) {
      const last = await prisma.reservation.findFirst({
        where: { tenantId, customerPhone: phone },
        orderBy: { createdAt: 'desc' },
        select: { customerName: true },
      });
      if (last?.customerName) {
        finalName = last.customerName;
        await prisma.customer.update({ where: { id: customer.id }, data: { name: finalName } });
      }
    }

    const token = signCustomerToken({ customerId: customer.id, tenantId, phone });
    res.json({ token, customer: publicCustomer({ ...customer, name: finalName }) });
  } catch (error) {
    next(error);
  }
};

/** GET /api/customer/me */
export const getMe = async (req: CustomerRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const customer = await prisma.customer.findUnique({ where: { id: req.customer!.customerId } });
    if (!customer || customer.tenantId !== req.customer!.tenantId) {
      res.status(401).json({ error: 'Please sign in again.', code: 'customer_auth_required' });
      return;
    }
    res.json({ customer: publicCustomer(customer) });
  } catch (error) {
    next(error);
  }
};

/** PATCH /api/customer/me { name } */
export const updateMe = async (req: CustomerRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 60) : '';
    if (!name) throw new AppError('Enter your name.', 400);
    const customer = await prisma.customer.update({ where: { id: req.customer!.customerId }, data: { name } });
    res.json({ customer: publicCustomer(customer) });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/customer/bookings: every booking, session and food order made with this phone at this
 * venue, newest first. One list the app can render without knowing which device made what.
 */
export const getMyBookings = async (req: CustomerRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { tenantId, phone } = req.customer!;
    const take = 50;

    const [sessions, reservations, orders] = await Promise.all([
      prisma.session.findMany({
        where: { tenantId, customerPhone: phone },
        orderBy: { createdAt: 'desc' },
        take,
        include: { activity: { select: { name: true } }, unit: { select: { name: true } } },
      }),
      prisma.reservation.findMany({
        // Reservations that became a session are shown as the session.
        where: { tenantId, customerPhone: phone, sessions: { none: {} } },
        orderBy: { createdAt: 'desc' },
        take,
        include: { activity: { select: { name: true } }, unit: { select: { name: true } } },
      }),
      prisma.foodOrder.findMany({
        where: { tenantId, customerPhone: phone },
        orderBy: { createdAt: 'desc' },
        take,
        include: { items: { include: { menuItem: { select: { name: true } } } } },
      }),
    ]);

    const items = [
      ...sessions.map((s) => ({
        kind: 'session' as const,
        id: s.id,
        title: s.activity?.name ?? 'Session',
        unitName: s.unit?.name ?? null,
        status: s.status,
        amount: s.finalAmount ?? s.amount ?? s.baseAmount,
        paymentStatus: s.paymentStatus,
        startTime: s.actualStartTime ?? s.startTime,
        endTime: s.actualEndTime ?? s.endTime,
        durationMinutes: s.durationMinutes ?? s.duration,
        createdAt: s.createdAt,
      })),
      ...reservations.map((r) => ({
        kind: 'reservation' as const,
        id: r.id,
        title: r.activity?.name ?? 'Booking',
        unitName: r.unit?.name ?? null,
        status: r.status,
        amount: r.amount,
        paymentStatus: r.status === 'payment_confirmed' ? 'paid' : 'pending',
        startTime: r.startTime,
        endTime: r.endTime,
        durationMinutes: r.durationMinutes,
        createdAt: r.createdAt,
      })),
      ...orders.map((o) => ({
        kind: 'order' as const,
        id: o.id,
        title: o.items.length === 1 ? o.items[0].menuItem?.name ?? 'Food order' : `Food order, ${o.items.reduce((n, i) => n + i.quantity, 0)} items`,
        unitName: null,
        status: o.status,
        amount: o.totalAmount,
        paymentStatus: o.paymentStatus,
        startTime: o.createdAt,
        endTime: null,
        durationMinutes: null,
        createdAt: o.createdAt,
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    res.json({ items: items.slice(0, 60) });
  } catch (error) {
    next(error);
  }
};
