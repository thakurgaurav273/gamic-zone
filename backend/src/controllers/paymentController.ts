import { Request, Response, NextFunction } from 'express';
import Razorpay from 'razorpay';
import type { Server as SocketIOServer } from 'socket.io';
import type { Session } from '@prisma/client';
import { basePrisma, prisma } from '../config/database.js';
import { runWithContext } from '../lib/requestContext.js';
import { bookingPaid } from '../lib/bookingEmails.js';
import { isUuid } from '../types/domain.js';
import { AppError } from '../middleware/errorHandler.js';
import { redisUtils } from '../config/redis.js';
import { broadcastSessionEvent, broadcastAvailabilityChange } from '../websocket/server.js';
import { addToWaitingQueue } from '../lib/queueManager.js';
import { claimUnit, releaseUnit } from '../lib/units.js';
import { checkInWindowMinutes, isAtVenue } from '../lib/sessionStart.js';
import {
  verifyCheckoutSignature,
  verifyWebhookSignature,
  checkFetchedPayment,
  toPaise,
} from '../lib/paymentSecurity.js';

type PayableType = 'reservation' | 'session' | 'order';

/**
 * Loads what is being paid for and the amount the SERVER expects (never the client's figure).
 * `providerOrderId` is the Razorpay order previously created for this entity.
 */
const loadPayable = async (type: PayableType, entityId: string) => {
  if (type === 'reservation') {
    const r = await prisma.reservation.findUnique({ where: { id: entityId } });
    if (!r) throw new AppError('Reservation not found', 404);
    return { amount: r.amount, providerOrderId: r.paymentIntentId, paid: r.status !== 'pending_payment', paymentId: r.paymentId };
  }
  if (type === 'session') {
    const s = await prisma.session.findUnique({ where: { id: entityId } });
    if (!s) throw new AppError('Session not found', 404);
    return {
      amount: s.finalAmount ?? s.amount ?? s.baseAmount,
      providerOrderId: s.razorpayOrderId,
      paid: s.paymentStatus === 'paid',
      paymentId: s.paymentId,
    };
  }
  const o = await prisma.foodOrder.findUnique({ where: { id: entityId } });
  if (!o) throw new AppError('Order not found', 404);
  return { amount: o.totalAmount, providerOrderId: o.razorpayOrderId, paid: o.paymentStatus === 'paid', paymentId: o.paymentId };
};

/** Venue of the entity a webhook is about (looked up without the tenancy filter). */
async function webhookTenant(entityType: string, entityId: string): Promise<{ tenantId: string; branchId: string | null } | null> {
  if (!isUuid(entityId)) return null;
  const select = { tenantId: true, branchId: true } as const;
  const row =
    entityType === 'session'
      ? await basePrisma.session.findUnique({ where: { id: entityId }, select })
      : entityType === 'reservation'
        ? await basePrisma.reservation.findUnique({ where: { id: entityId }, select })
        : await basePrisma.foodOrder.findUnique({ where: { id: entityId }, select });
  return row?.tenantId ? { tenantId: row.tenantId, branchId: row.branchId ?? null } : null;
}

const emitAdmin = async (event: string, payload: Record<string, unknown>) => {
  const { getIO, toAdmins } = await import('../websocket/server.js');
  toAdmins(getIO())?.emit(event, { ...payload, timestamp: new Date().toISOString() });
};

const getRazorpay = (): Razorpay => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  if (!keyId || !keySecret) {
    throw new AppError('Razorpay credentials not configured', 500);
  }

  return new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });
};

/**
 * Stores every webhook. Returns false when this provider event id was already stored,
 * so a redelivered webhook is acknowledged but not applied twice.
 */
const logPaymentEvent = async (payload: any, providerEventId: string | undefined): Promise<boolean> => {
  const payment = payload?.payload?.payment?.entity;
  const order = payload?.payload?.order?.entity;
  const notes = payment?.notes || order?.notes || {};
  const rawAmount = payment?.amount ?? order?.amount;
  try {
    await prisma.paymentEvent.create({
      data: {
        provider: 'razorpay',
        providerEventId: providerEventId || null,
        event: payload?.event,
        entityType: notes?.type,
        entityId: notes?.entityId,
        orderId: payment?.order_id || order?.id,
        paymentId: payment?.id,
        status: payment?.status,
        amount: rawAmount != null ? Number(rawAmount) : null,
        currency: payment?.currency || order?.currency,
        notes,
        rawPayload: payload,
      },
    });
    return true;
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return false; // duplicate delivery of the same event
    }
    console.error('Failed to log payment event:', error);
    return true; // logging failure must not block processing
  }
};

const isKnownEntityType = (value: any): value is 'reservation' | 'session' | 'order' =>
  value === 'reservation' || value === 'session' || value === 'order';

/** Apply a webhook payment result to the reservation/session/order it belongs to. */
const applyWebhookPayment = async (
  result: 'failed' | 'captured',
  entityType: string,
  entityId: string,
  payment: { id?: string; order_id?: string; amount?: number | string; status?: string }
) => {
  if (!isKnownEntityType(entityType) || !isUuid(entityId)) {
    console.error('Webhook for unknown entity:', entityType, entityId);
    return;
  }

  if (result === 'failed') {
    // A failed attempt is not final: Razorpay lets the customer retry on the same order,
    // and the customer may still choose cash. Only record it for sessions/orders.
    if (entityType !== 'reservation') {
      const data = { paymentStatus: 'failed', paymentId: payment.id };
      if (entityType === 'session') {
        await prisma.session.updateMany({ where: { id: entityId, paymentStatus: 'pending' }, data });
      } else {
        await prisma.foodOrder.updateMany({ where: { id: entityId, paymentStatus: 'pending' }, data });
      }
    }
    return;
  }

  // Captured: only accept it for the order we created for this entity, at the server-side amount.
  const payable = await loadPayable(entityType, entityId).catch(() => null);
  if (!payable || !payable.providerOrderId) {
    console.error('Captured webhook for entity without a payment order:', entityType, entityId);
    return;
  }
  const problem = checkFetchedPayment(payment, {
    orderId: payable.providerOrderId,
    amountPaise: toPaise(payable.amount),
  });
  if (problem) {
    console.error('Rejected captured webhook:', problem, { entityType, entityId, paymentId: payment.id });
    await emitAdmin('payment_failed', { type: entityType, entityId, paymentId: payment.id, message: `Payment needs review: ${problem}` });
    return;
  }

  if (entityType === 'reservation') {
    await prisma.reservation.updateMany({
      where: { id: entityId, status: 'pending_payment' },
      data: { status: 'payment_confirmed', paymentId: payment.id, confirmedAt: new Date() },
    });
    return;
  }
  const data = { paymentStatus: 'paid', paymentId: payment.id };
  if (entityType === 'session') {
    await prisma.session.updateMany({ where: { id: entityId, paymentStatus: { in: ['pending', 'failed', 'offline'] } }, data });
  } else {
    await prisma.foodOrder.updateMany({ where: { id: entityId, paymentStatus: { in: ['pending', 'failed', 'offline'] } }, data });
  }
};

export const createPaymentOrder = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // `amount` from the client is ignored: the price is always taken from the record.
    const { type, entityId, customerName, customerPhone } = req.body;

    if (!isKnownEntityType(type)) {
      throw new AppError('Invalid payment type', 400);
    }
    if (!isUuid(entityId)) {
      throw new AppError('Invalid entity id', 400);
    }

    const payable = await loadPayable(type, entityId);
    if (payable.paid) {
      throw new AppError(type === 'reservation' ? 'Reservation is not in pending payment status' : 'Already paid', 400);
    }
    const amountPaise = toPaise(payable.amount);
    if (!Number.isFinite(amountPaise) || amountPaise < 100) {
      throw new AppError('Nothing to pay for this booking', 400);
    }

    const razorpay = getRazorpay();
    const receipt = `${type.substring(0, 3)}-${entityId.slice(-10)}-${Date.now() % 10000000}`;
    const order = await razorpay.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt,
      notes: {
        type,
        entityId,
        customerName: String(customerName || '').slice(0, 100),
        customerPhone: String(customerPhone || '').replace(/\D/g, '').slice(0, 15),
      },
    });

    // Remember which Razorpay order belongs to this entity; verify() only accepts that order.
    if (type === 'reservation') {
      await prisma.reservation.update({ where: { id: entityId }, data: { paymentIntentId: order.id } });
    } else if (type === 'session') {
      await prisma.session.update({ where: { id: entityId }, data: { razorpayOrderId: order.id } });
    } else {
      await prisma.foodOrder.update({ where: { id: entityId }, data: { razorpayOrderId: order.id } });
    }

    res.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
    });
  } catch (error: any) {
    console.error('Razorpay order creation failed:', {
      message: error.message,
      statusCode: error.statusCode,
      code: error.code,
      type: req.body?.type,
      entityId: req.body?.entityId,
    });
    next(error);
  }
};

export const verifyPayment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, type, entityId } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      throw new AppError('Payment verification data missing', 400);
    }

    if (!verifyCheckoutSignature(razorpay_order_id, razorpay_payment_id, razorpay_signature, process.env.RAZORPAY_KEY_SECRET || '')) {
      throw new AppError('Invalid payment signature', 400);
    }
    if (!isKnownEntityType(type) || !isUuid(entityId)) {
      throw new AppError('Invalid payment type or entity', 400);
    }

    // The Razorpay order must be the one we created for THIS entity, and the payment must be
    // real, successful and for the server-side amount. Stops reuse of a cheap payment elsewhere.
    const payable = await loadPayable(type, entityId);
    if (!payable.providerOrderId || payable.providerOrderId !== razorpay_order_id) {
      throw new AppError('Payment does not belong to this booking', 400);
    }
    const fetched: any = await getRazorpay().payments.fetch(razorpay_payment_id);
    const problem = checkFetchedPayment(fetched, { orderId: razorpay_order_id, amountPaise: toPaise(payable.amount) });
    if (problem) {
      throw new AppError(problem, 400);
    }

    if (type === 'reservation') {
      if (!isUuid(entityId)) {
        throw new AppError('Invalid reservation id', 400);
      }
      const reservation = await prisma.reservation.findUnique({
        where: { id: entityId },
        include: { activity: true },
      });
      if (!reservation) {
        throw new AppError('Reservation not found', 404);
      }

      const sameCapturedPayment =
        reservation.status === 'payment_confirmed' && reservation.paymentId === razorpay_payment_id;
      if (reservation.status !== 'pending_payment' && !sameCapturedPayment) {
        throw new AppError('Reservation is not in pending payment status', 400);
      }

      // Retry / webhook-first case: the same payment was already applied. Return what exists.
      if (sameCapturedPayment) {
        const existing = await prisma.session.findFirst({
          where: { reservationId: reservation.id },
          orderBy: { createdAt: 'desc' },
        });
        if (existing) {
          res.json({ success: true, message: 'Payment already verified.', sessionId: existing.id, reservationId: reservation.id, queued: false });
          return;
        }
        const queued = await prisma.waitingQueue.findFirst({ where: { reservationId: reservation.id, status: 'waiting' } });
        if (queued) {
          res.json({ success: true, message: 'Payment already verified.', queued: true, reservationId: reservation.id });
          return;
        }
        // Confirmed by webhook but not started yet: fall through and start it now.
      }

      // Atomically take the unit; if someone else got it first, the customer is queued instead.
      const unit = reservation.unitId && (await claimUnit(reservation.unitId))
        ? await prisma.activityUnit.findUnique({ where: { id: reservation.unitId } })
        : null;

      if (unit) {
        await prisma.reservation.update({
          where: { id: reservation.id },
          data: { status: 'payment_confirmed', paymentId: razorpay_payment_id, confirmedAt: new Date() },
        });

        await redisUtils.delete(`reservation:${reservation.id}`);

        const activity = reservation.activity;

        // Booked away from the venue: hold the station and start the clock on check-in (or at the deadline).
        const held = !isAtVenue(reservation.qrContext);
        const paidAt = new Date();
        const actualStartTime = held ? new Date(paidAt.getTime() + checkInWindowMinutes() * 60_000) : paidAt;
        const endTime = new Date(actualStartTime.getTime() + reservation.durationMinutes * 60 * 1000);

        let session: Session;
        try {
        session = await prisma.session.create({
          data: {
          reservationId: reservation.id,
          accessTokenHash: reservation.accessTokenHash,
          customerId: reservation.customerId ?? null,
          activityId: activity.id,
          activityType: activity.type,
          unitId: unit.id,
          startTime: actualStartTime,
          endTime: endTime,
          durationMinutes: reservation.durationMinutes,
          duration: reservation.durationMinutes,
          baseAmount: reservation.amount,
          amount: reservation.amount,
          players: reservation.players,
          priceDetails: reservation.priceDetails ?? undefined,
          status: held ? 'scheduled' : 'active',
          actualStartTime: held ? null : actualStartTime,
          customerName: reservation.customerName,
          customerPhone: reservation.customerPhone,
          qrContext: reservation.qrContext ?? {},
          paymentStatus: 'paid',
          },
        });
        } catch (err) {
          await releaseUnit(unit.id);
          throw err;
        }

        if (!held) {
          // Initialize Redis state immediately for sync
          await redisUtils.setSessionState(session.id, {
            status: 'active',
            started_at: actualStartTime.getTime().toString(),
            elapsed_seconds: '0',
          });

          await prisma.waitingQueue.updateMany({
            where: { reservationId: reservation.id, status: 'waiting' },
            data: { status: 'assigned', assignedAt: actualStartTime, sessionId: session.id },
          });
        }

        const { getIO, notifyCustomerByPhone, toAdmins } = await import('../websocket/server.js');
        const io = getIO() as any;
        if (io && !held) {
          notifyCustomerByPhone(reservation.customerPhone, 'session_started', {
            session_id: session.id,
            reservation_id: reservation.id,
            activity_id: activity.id,
            start_time: session.startTime.toISOString(),
          });

          // Instantly update admin panel
          toAdmins(io)?.emit('queue_updated', {
            action: 'assigned',
            entryId: reservation.id,
            type: 'reservation',
            sessionId: session.id
          });

          toAdmins(io)?.emit('payment_completed', {
            type: 'reservation',
            reservationId: entityId,
            status: 'active',
            message: 'Payment verified. Session started.',
          });
        } else if (io && held) {
          toAdmins(io)?.emit('payment_completed', {
            type: 'reservation',
            reservationId: entityId,
            status: 'scheduled',
            message: `Paid online. Station held until ${actualStartTime.toISOString()} for check-in.`,
          });
        }

        broadcastSessionEvent('booking_confirmed', {
          reservation_id: reservation.id,
          session_id: session.id,
        });
        broadcastAvailabilityChange(reservation.activityId, 'occupied');
        bookingPaid(session.id);

        res.json({
          success: true,
          message: held ? 'Payment verified. Your station is held. Check in when you arrive.' : 'Payment verified. Session started.',
          sessionId: session.id,
          reservationId: reservation.id,
          queued: false,
          held,
          checkInBy: held ? actualStartTime.toISOString() : null,
        });
        return;
      } else {
        await addToWaitingQueue(
          entityId,
          reservation.activityId,
          reservation.customerName,
          reservation.customerPhone,
          reservation.durationMinutes,
          reservation.amount,
          razorpay_payment_id,
          'paid',
          reservation.qrContext
        );

        await prisma.reservation.update({
          where: { id: reservation.id },
          data: { status: 'payment_confirmed', paymentId: razorpay_payment_id, confirmedAt: new Date() },
        });

        await redisUtils.delete(`reservation:${reservation.id}`);

        const { getIO, toAdmins } = await import('../websocket/server.js');
        const io = getIO() as SocketIOServer | null;
        if (io) {
          toAdmins(io)?.emit('payment_completed', {
            type: 'reservation',
            reservationId: entityId,
            status: 'queued',
            message: 'Payment successful. Customer added to waiting queue.',
          });
        }

        res.json({
          success: true,
          message: 'Payment verified. You have been added to the waiting queue.',
          queued: true,
          reservationId: entityId,
        });
        return;
      }
    } else if (type === 'session') {
      const session = isUuid(entityId) ? await prisma.session.findUnique({ where: { id: entityId } }) : null;
      if (!session) {
        throw new AppError('Session not found', 404);
      }

      if (session.paymentStatus === 'paid' && session.paymentId !== razorpay_payment_id) {
        throw new AppError('Session is already paid', 400);
      }
      await prisma.session.update({
        where: { id: session.id },
        data: { paymentStatus: 'paid', paymentId: razorpay_payment_id },
      });
      await emitAdmin('payment_completed', { type: 'session', sessionId: session.id, amount: payable.amount, paymentMethod: 'online' });

      res.json({ success: true, message: 'Session payment verified' });
    } else if (type === 'order') {
      const order = isUuid(entityId) ? await prisma.foodOrder.findUnique({ where: { id: entityId } }) : null;
      if (!order) {
        throw new AppError('Order not found', 404);
      }

      if (order.paymentStatus === 'paid' && order.paymentId !== razorpay_payment_id) {
        throw new AppError('Order is already paid', 400);
      }
      await prisma.foodOrder.update({
        where: { id: order.id },
        data: { paymentStatus: 'paid', paymentId: razorpay_payment_id },
      });
      await emitAdmin('payment_completed', { type: 'order', orderId: order.id, amount: payable.amount, paymentMethod: 'online' });

      res.json({ success: true, message: 'Order payment verified' });
    } else {
      throw new AppError('Invalid payment type', 400);
    }
  } catch (error) {
    next(error);
  }
};

export const markOfflinePayment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { type, entityId } = req.body;

    if (!type || !entityId) {
      throw new AppError('Type and entity ID are required', 400);
    }

    if (type === 'reservation') {
      const reservation = isUuid(entityId)
        ? await prisma.reservation.findUnique({ where: { id: entityId } })
        : null;
      if (!reservation) {
        throw new AppError('Reservation not found', 404);
      }

      if (reservation.status !== 'pending_payment') {
        throw new AppError('Reservation is not in pending payment status', 400);
      }

      await prisma.reservation.update({
        where: { id: reservation.id },
        data: { status: 'pending_approval', paymentId: 'offline' },
      });

      await redisUtils.delete(`reservation:${reservation.id}`);

      const { getIO, toAdmins } = await import('../websocket/server.js');
      const io = getIO() as SocketIOServer | null;
      if (io) {
        toAdmins(io)?.emit('pending_approval', {
          type: 'reservation',
          reservationId: reservation.id,
          customerName: reservation.customerName,
          customerPhone: reservation.customerPhone,
          amount: reservation.amount,
          durationMinutes: reservation.durationMinutes,
          activityId: reservation.activityId,
          message: 'Cash payment requires admin approval',
          timestamp: new Date().toISOString(),
        });
      }

      res.json({
        success: true,
        message: 'Payment recorded. Waiting for admin approval to assign system.',
        requiresApproval: true,
        reservationId: reservation.id,
      });
      return;
    } else if (type === 'session') {
      const session = isUuid(entityId) ? await prisma.session.findUnique({ where: { id: entityId } }) : null;

      if (!session) {
        throw new AppError('Session not found', 404);
      }

      // Public callers can only declare "I'll pay cash at the counter" on an unpaid session.
      // They can never downgrade/overwrite a paid or failed state.
      if (session.paymentStatus !== 'pending' && session.paymentStatus !== 'failed') {
        throw new AppError(`Session payment is already ${session.paymentStatus}`, 400);
      }
      await prisma.session.update({ where: { id: session.id }, data: { paymentStatus: 'offline' } });
      await emitAdmin('payment_completed', { type: 'session', sessionId: session.id, amount: session.finalAmount ?? session.amount ?? session.baseAmount, paymentMethod: 'offline' });

      res.json({ success: true, message: 'Cash payment recorded. Please pay at the counter.' });
    } else if (type === 'order') {
      const order = isUuid(entityId) ? await prisma.foodOrder.findUnique({ where: { id: entityId } }) : null;

      if (!order) {
        throw new AppError('Order not found', 404);
      }

      if (order.paymentStatus !== 'pending' && order.paymentStatus !== 'failed') {
        throw new AppError(`Order payment is already ${order.paymentStatus}`, 400);
      }
      await prisma.foodOrder.update({ where: { id: order.id }, data: { paymentStatus: 'offline' } });
      await emitAdmin('payment_completed', { type: 'order', orderId: order.id, amount: order.totalAmount, paymentMethod: 'offline' });

      res.json({ success: true, message: 'Cash payment recorded. Please pay at the counter.' });
    } else {
      throw new AppError('Invalid payment type', 400);
    }
  } catch (error) {
    next(error);
  }
};

export const handleWebhook = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
    const signature = req.headers['x-razorpay-signature'] as string | undefined;
    const providerEventId = req.headers['x-razorpay-event-id'] as string | undefined;

    if (!secret) {
      throw new AppError('Webhook secret not configured', 500);
    }
    if (!signature) {
      throw new AppError('Webhook signature missing', 400);
    }

    // express.raw() is mounted for this route in server.ts, so req.body is the exact bytes Razorpay signed.
    const rawBody: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body ?? {}));
    if (!verifyWebhookSignature(rawBody, signature, secret)) {
      throw new AppError('Invalid webhook signature', 400);
    }

    let body: any;
    try {
      body = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new AppError('Invalid webhook payload', 400);
    }

    const event = body.event;
    const payment = body?.payload?.payment?.entity || {};
    const order = body?.payload?.order?.entity;
    const notes = payment?.notes || order?.notes || {};
    const entityType = notes?.type as string | undefined;
    const entityId = notes?.entityId as string | undefined;

    // Webhooks come from Razorpay, not from a venue: run them as the venue that owns the booking or order.
    const tenant = entityType && entityId ? await webhookTenant(entityType, entityId) : null;
    const asVenue = <T>(fn: () => Promise<T>) =>
      tenant ? runWithContext({ tenantId: tenant.tenantId, branchId: tenant.branchId, source: 'default', path: 'webhook' }, fn) : fn();

    const isNew = await asVenue(() => logPaymentEvent(body, providerEventId));
    if (!isNew) {
      res.json({ received: true, duplicate: true });
      return;
    }

    if (event === 'payment.failed' && entityType && entityId) {
      await asVenue(async () => {
        await applyWebhookPayment('failed', entityType, entityId, payment);
        await emitAdmin('payment_failed', {
          type: entityType,
          entityId,
          paymentId: payment.id,
          message: 'Payment failed webhook received',
        });
      });
    }

    if (event === 'payment.captured' && entityType && entityId) {
      await asVenue(() => applyWebhookPayment('captured', entityType, entityId, payment));
    }

    res.json({ received: true });
  } catch (error) {
    next(error);
  }
};
