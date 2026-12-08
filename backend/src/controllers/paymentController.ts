import { Request, Response, NextFunction } from 'express';
import Razorpay from 'razorpay';
import crypto from 'crypto';
import type { Server as SocketIOServer } from 'socket.io';
import { prisma } from '../config/database.js';
import { isUuid } from '../types/domain.js';
import { AppError } from '../middleware/errorHandler.js';
import { redisUtils } from '../config/redis.js';
import { broadcastSessionEvent, broadcastAvailabilityChange } from '../websocket/server.js';
import { addToWaitingQueue } from '../lib/queueManager.js';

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

const logPaymentEvent = async (payload: any) => {
  try {
    const event = payload?.event;
    const payment = payload?.payload?.payment?.entity;
    const order = payload?.payload?.order?.entity;
    const notes = payment?.notes || order?.notes || {};
    const paymentId = payment?.id;
    const orderId = payment?.order_id || order?.id;
    const rawAmount = payment?.amount ?? order?.amount;

    await prisma.paymentEvent.create({
      data: {
        provider: 'razorpay',
        event,
        entityType: notes?.type,
        entityId: notes?.entityId,
        orderId,
        paymentId,
        status: payment?.status,
        amount: rawAmount != null ? Number(rawAmount) : null,
        currency: payment?.currency || order?.currency,
        notes,
        rawPayload: payload,
      },
    });
  } catch (error) {
    console.error('Failed to log payment event:', error);
  }
};

const isKnownEntityType = (value: any): value is 'reservation' | 'session' | 'order' =>
  value === 'reservation' || value === 'session' || value === 'order';

/** Apply a webhook payment result to the reservation/session/order it belongs to. */
const applyPaymentResult = async (
  result: 'failed' | 'captured',
  entityType: string,
  entityId: string,
  paymentId?: string
) => {
  if (!isKnownEntityType(entityType)) {
    console.error('Unexpected payment entity type:', entityType);
    return;
  }
  if (!isUuid(entityId)) {
    return;
  }

  if (entityType === 'reservation') {
    await prisma.reservation.updateMany({
      where: { id: entityId, status: 'pending_payment' },
      data:
        result === 'captured'
          ? { status: 'payment_confirmed', paymentId, confirmedAt: new Date() }
          : { status: 'payment_failed', paymentId },
    });
    return;
  }

  const data = { paymentStatus: result === 'captured' ? 'paid' : 'failed', paymentId };
  if (entityType === 'session') {
    await prisma.session.updateMany({ where: { id: entityId, paymentStatus: 'pending' }, data });
  } else {
    await prisma.foodOrder.updateMany({ where: { id: entityId, paymentStatus: 'pending' }, data });
  }
};

const markPaymentFailed = (entityType: string, entityId: string, paymentId?: string) =>
  applyPaymentResult('failed', entityType, entityId, paymentId);

const markPaymentCaptured = (entityType: string, entityId: string, paymentId?: string) =>
  applyPaymentResult('captured', entityType, entityId, paymentId);

export const createPaymentOrder = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { amount, type, entityId, customerName, customerPhone } = req.body;
    console.log('--- Create Payment Order Debug ---');
    console.log('Body:', { amount, type, entityId, customerName, customerPhone });

    if (!amount || amount < 1) {
      throw new AppError('Invalid amount', 400);
    }

    if (!['reservation', 'session', 'order'].includes(type)) {
      throw new AppError('Invalid payment type', 400);
    }

    if (!isUuid(entityId)) {
      throw new AppError('Invalid entity id', 400);
    }

    if (type === 'reservation') {
      const reservation = await prisma.reservation.findUnique({ where: { id: entityId } });
      if (!reservation) {
        throw new AppError('Reservation not found', 404);
      }
      if (reservation.status !== 'pending_payment') {
        throw new AppError('Reservation is not in pending payment status', 400);
      }
    } else if (type === 'session') {
      const session = await prisma.session.findUnique({ where: { id: entityId } });
      if (!session) {
        throw new AppError('Session not found', 404);
      }
    } else if (type === 'order') {
      const order = await prisma.foodOrder.findUnique({ where: { id: entityId } });
      if (!order) {
        throw new AppError('Order not found', 404);
      }
    }

    const razorpay = getRazorpay();

    const receipt = `${type.substring(0, 3)}-${entityId.toString().substring(entityId.toString().length - 10)}-${Date.now() % 10000000}`;
    const options = {
      amount: Math.round(amount * 100),
      currency: 'INR',
      receipt: receipt,
      notes: {
        type,
        entityId,
        customerName,
        customerPhone,
      },
    };

    const order = await razorpay.orders.create(options);

    if (type === 'session') {
      await prisma.session.update({ where: { id: entityId }, data: { razorpayOrderId: order.id } });
    } else if (type === 'order') {
      await prisma.foodOrder.update({ where: { id: entityId }, data: { razorpayOrderId: order.id } });
    }

    res.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
    });
  } catch (error: any) {
    console.error('--- Razorpay Order Creation Failed ---');
    console.error('Error Details:', {
      message: error.message,
      statusCode: error.statusCode,
      error: error.error,
      code: error.code,
      body: req.body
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

    const text = `${razorpay_order_id}|${razorpay_payment_id}`;
    const secret = process.env.RAZORPAY_KEY_SECRET || '';
    const generatedSignature = crypto
      .createHmac('sha256', secret)
      .update(text)
      .digest('hex');

    if (generatedSignature !== razorpay_signature) {
      throw new AppError('Invalid payment signature', 400);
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

      if (reservation.status !== 'pending_payment') {
        throw new AppError('Reservation is not in pending payment status', 400);
      }

      const unit = reservation.unitId
        ? await prisma.activityUnit.findUnique({ where: { id: reservation.unitId } })
        : null;
      const isUnitAvailable = unit && unit.status === 'available';

      if (unit && isUnitAvailable) {
        await prisma.reservation.update({
          where: { id: reservation.id },
          data: { status: 'payment_confirmed', paymentId: razorpay_payment_id, confirmedAt: new Date() },
        });

        await redisUtils.delete(`reservation:${reservation.id}`);

        const activity = reservation.activity;

        const actualStartTime = new Date();
        const endTime = new Date(actualStartTime.getTime() + reservation.durationMinutes * 60 * 1000);

        const session = await prisma.session.create({
          data: {
          reservationId: reservation.id,
          activityId: activity.id,
          activityType: activity.type,
          unitId: unit.id,
          startTime: actualStartTime,
          endTime: endTime,
          durationMinutes: reservation.durationMinutes,
          duration: reservation.durationMinutes,
          baseAmount: reservation.amount,
          amount: reservation.amount,
          status: 'active',
          actualStartTime: actualStartTime,
          customerName: reservation.customerName,
          customerPhone: reservation.customerPhone,
          qrContext: reservation.qrContext ?? {},
          paymentStatus: 'paid',
          },
        });

        await prisma.activityUnit.update({ where: { id: unit.id }, data: { status: 'occupied' } });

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

        const { getIO, notifyCustomerByPhone } = await import('../websocket/server.js');
        const io = getIO() as any;
        if (io) {
          notifyCustomerByPhone(reservation.customerPhone, 'session_started', {
            session_id: session.id,
            reservation_id: reservation.id,
            activity_id: activity.id,
            start_time: session.startTime.toISOString(),
          });

          // Instantly update admin panel
          io.of('/admin').emit('queue_updated', {
            action: 'assigned',
            entryId: reservation.id,
            type: 'reservation',
            sessionId: session.id
          });

          io.of('/admin').emit('payment_completed', {
            type: 'reservation',
            reservationId: entityId,
            status: 'active',
            message: 'Payment verified. Session started.',
          });
        }

        broadcastSessionEvent('booking_confirmed', {
          reservation_id: reservation.id,
          session_id: session.id,
        });
        broadcastAvailabilityChange(reservation.activityId, 'occupied');

        res.json({
          success: true,
          message: 'Payment verified. Session started.',
          sessionId: session.id,
          reservationId: reservation.id,
          queued: false,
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

        const { getIO } = await import('../websocket/server.js');
        const io = getIO() as SocketIOServer | null;
        if (io) {
          (io as any).of('/admin').emit('payment_completed', {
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

      await prisma.session.update({
        where: { id: session.id },
        data: { paymentStatus: 'paid', paymentId: razorpay_payment_id },
      });

      res.json({ success: true, message: 'Session payment verified' });
    } else if (type === 'order') {
      const order = isUuid(entityId) ? await prisma.foodOrder.findUnique({ where: { id: entityId } }) : null;
      if (!order) {
        throw new AppError('Order not found', 404);
      }

      await prisma.foodOrder.update({
        where: { id: order.id },
        data: { paymentStatus: 'paid', paymentId: razorpay_payment_id },
      });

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

      const { getIO } = await import('../websocket/server.js');
      const io = getIO() as SocketIOServer | null;
      if (io) {
        (io as any).of('/admin').emit('pending_approval', {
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

      await prisma.session.update({ where: { id: session.id }, data: { paymentStatus: 'offline' } });

      res.json({ success: true, message: 'Session marked as paid offline' });
    } else if (type === 'order') {
      const order = isUuid(entityId) ? await prisma.foodOrder.findUnique({ where: { id: entityId } }) : null;

      if (!order) {
        throw new AppError('Order not found', 404);
      }

      await prisma.foodOrder.update({ where: { id: order.id }, data: { paymentStatus: 'offline' } });

      res.json({ success: true, message: 'Order marked as paid offline' });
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
    const signature = req.headers['x-razorpay-signature'] as string;

    if (!signature) {
      throw new AppError('Webhook signature missing', 400);
    }

    const text = JSON.stringify(req.body);
    const generatedSignature = crypto
      .createHmac('sha256', secret)
      .update(text)
      .digest('hex');

    if (generatedSignature !== signature) {
      throw new AppError('Invalid webhook signature', 400);
    }

    const event = req.body.event;
    const payment = req.body?.payload?.payment?.entity;
    const order = req.body?.payload?.order?.entity;
    const notes = payment?.notes || order?.notes || {};
    const entityType = notes?.type as 'reservation' | 'session' | 'order' | undefined;
    const entityId = notes?.entityId as string | undefined;
    const paymentId = payment?.id as string | undefined;

    await logPaymentEvent(req.body);

    if (event === 'payment.failed' && entityType && entityId) {
      console.error('Payment failed webhook received:', {
        entityType,
        entityId,
        paymentId,
      });
      await markPaymentFailed(entityType, entityId, paymentId);

      const { getIO } = await import('../websocket/server.js');
      const io = getIO() as SocketIOServer | null;
      if (io) {
        (io as any).of('/admin').emit('payment_failed', {
          type: entityType,
          entityId,
          paymentId,
          message: 'Payment failed webhook received',
        });
      }
    }

    if (event === 'payment.captured' && entityType && entityId) {
      await markPaymentCaptured(entityType, entityId, paymentId);
    }

    res.json({ received: true });
  } catch (error) {
    next(error);
  }
};
