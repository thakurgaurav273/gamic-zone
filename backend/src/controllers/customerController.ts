import { Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { AppError } from '../middleware/errorHandler.js';
import { CustomerRequest, requestTenantId, signCustomerToken } from '../middleware/customerAuth.js';
import { normalizePhone, maskPhone } from '../lib/phone.js';
import { otpProvider, requestEmailCode, requestOtp, verifyEmailCode, verifyOtp } from '../lib/otp.js';
import { emailAvailable } from '../lib/email.js';
import { basePrisma } from '../config/database.js';
import { normalizeEmail } from './authController.js';

async function tenantOrThrow(): Promise<string> {
  const tenantId = await requestTenantId();
  if (!tenantId) throw new AppError('This venue is not set up yet.', 503);
  return tenantId;
}

type CustomerRow = { id: string; phone: string | null; phoneVerifiedAt?: Date | null; email: string | null; name: string | null };
const publicCustomer = (c: CustomerRow) => ({ id: c.id, phone: c.phone, email: c.email, name: c.name });
/** Token claims: the phone only counts once it was proven with a code. */
const claims = (c: CustomerRow, tenantId: string) => ({
  customerId: c.id,
  tenantId,
  phone: c.phone && c.phoneVerifiedAt ? c.phone : null,
  email: c.email,
});

async function venueName(tenantId: string) {
  const t = await basePrisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } });
  return t?.name ?? 'Joyrack';
}

/** GET /api/customer/auth/options — which sign-in methods this server can offer. */
export const signInOptions = async (_req: CustomerRequest, res: Response) => {
  res.json({ email: emailAvailable(), phone: otpProvider() !== null });
};

/** POST /api/customer/auth/email/request { email } */
export const requestEmailSignIn = async (req: CustomerRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!email) throw new AppError('Enter a valid email address.', 400);
    const tenantId = await tenantOrThrow();
    const result = await requestEmailCode(tenantId, email, await venueName(tenantId));
    res.json({ sent: true, email, ...result });
  } catch (error) {
    next(error);
  }
};

/** POST /api/customer/auth/email/verify { email, code, name? } -> { token, customer } */
export const verifyEmailSignIn = async (req: CustomerRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!email) throw new AppError('Enter a valid email address.', 400);
    const code = String(req.body?.code ?? '').replace(/\D/g, '');
    if (code.length !== 6) throw new AppError('Enter the 6-digit code.', 400);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 60) : '';

    const tenantId = await tenantOrThrow();
    await verifyEmailCode(tenantId, email, code);

    const customer = await prisma.customer.upsert({
      where: { tenantId_email: { tenantId, email } },
      create: { tenantId, email, name: name || null, lastLoginAt: new Date() },
      update: { lastLoginAt: new Date(), ...(name ? { name } : {}) },
    });
    const token = signCustomerToken(claims(customer, tenantId));
    res.json({ token, customer: publicCustomer(customer) });
  } catch (error) {
    next(error);
  }
};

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

    const now = new Date();
    const customer = await prisma.customer.upsert({
      where: { tenantId_phone: { tenantId, phone } },
      create: { tenantId, phone, phoneVerifiedAt: now, name: name || null, lastLoginAt: now },
      update: { lastLoginAt: now, phoneVerifiedAt: now, ...(name ? { name } : {}) },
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

    const token = signCustomerToken(claims(customer, tenantId));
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
 * GET /api/customer/bookings: every booking, session and food order this customer made while signed in, plus
 * (when they proved their phone) everything made with that phone at this venue, newest first.
 */
export const getMyBookings = async (req: CustomerRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { tenantId, phone, customerId } = req.customer!;
    const take = 50;
    const mine = { tenantId, OR: [{ customerId }, ...(phone ? [{ customerPhone: phone }] : [])] };

    const [sessions, reservations, orders] = await Promise.all([
      prisma.session.findMany({
        where: mine,
        orderBy: { createdAt: 'desc' },
        take,
        include: { activity: { select: { name: true } }, unit: { select: { name: true } } },
      }),
      prisma.reservation.findMany({
        // Reservations that became a session are shown as the session.
        where: { ...mine, sessions: { none: {} } },
        orderBy: { createdAt: 'desc' },
        take,
        include: { activity: { select: { name: true } }, unit: { select: { name: true } } },
      }),
      prisma.foodOrder.findMany({
        where: mine,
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
