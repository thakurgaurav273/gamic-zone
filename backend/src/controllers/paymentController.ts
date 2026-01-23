import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Razorpay from 'razorpay';
import crypto from 'crypto';
import type { Server as SocketIOServer } from 'socket.io';
import { SessionModel } from '../models/Session.js';
import { FoodOrderModel } from '../models/Order.js';
import { ReservationModel } from '../models/Reservation.js';
import { WaitingQueueModel } from '../models/WaitingQueue.js';
import { ActivityUnitModel, ActivityModel } from '../models/Activity.js';
import { PaymentEventModel } from '../models/PaymentEvent.js';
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

    await PaymentEventModel.create({
      provider: 'razorpay',
      event,
      entityType: notes?.type,
      entityId: notes?.entityId,
      orderId,
      paymentId,
      status: payment?.status,
      amount: payment?.amount || order?.amount,
      currency: payment?.currency || order?.currency,
      notes,
      rawPayload: payload,
    });
  } catch (error) {
    console.error('Failed to log payment event:', error);
  }
};

const isKnownEntityType = (value: any): value is 'reservation' | 'session' | 'order' =>
  value === 'reservation' || value === 'session' || value === 'order';

const markPaymentFailed = async (
  entityType: string,
  entityId: string,
  paymentId?: string
) => {
  if (!isKnownEntityType(entityType)) {
    console.error('Unexpected payment entity type:', entityType);
    return;
  }
  if (!mongoose.Types.ObjectId.isValid(entityId)) {
    return;
  }

  if (entityType === 'reservation') {
    const reservation = await ReservationModel.findById(entityId);
    if (reservation && reservation.status === 'pending_payment') {
      reservation.status = 'payment_failed';
      reservation.paymentId = paymentId;
      await reservation.save();
    }
    return;
  }

  const updateId = new mongoose.Types.ObjectId(entityId);
  if (entityType === 'session') {
    const session = await SessionModel.findById(updateId).select('paymentStatus');
    if (!session || session.paymentStatus !== 'pending') {
      return;
    }
    await SessionModel.findByIdAndUpdate(updateId, {
      paymentStatus: 'failed',
      paymentId,
    });
    return;
  }

  const order = await FoodOrderModel.findById(updateId).select('paymentStatus');
  if (!order || order.paymentStatus !== 'pending') {
    return;
  }
  await FoodOrderModel.findByIdAndUpdate(updateId, {
    paymentStatus: 'failed',
    paymentId,
  });
};

const markPaymentCaptured = async (
  entityType: string,
  entityId: string,
  paymentId?: string
) => {
  if (!isKnownEntityType(entityType)) {
    console.error('Unexpected payment entity type:', entityType);
    return;
  }
  if (!mongoose.Types.ObjectId.isValid(entityId)) {
    return;
  }

  if (entityType === 'reservation') {
    const reservation = await ReservationModel.findById(entityId);
    if (reservation && reservation.status === 'pending_payment') {
      reservation.status = 'payment_confirmed';
      reservation.paymentId = paymentId;
      reservation.confirmedAt = new Date();
      await reservation.save();
    }
    return;
  }

  const updateId = new mongoose.Types.ObjectId(entityId);
  if (entityType === 'session') {
    const session = await SessionModel.findById(updateId).select('paymentStatus');
    if (!session || session.paymentStatus !== 'pending') {
      return;
    }
    await SessionModel.findByIdAndUpdate(updateId, {
      paymentStatus: 'paid',
      paymentId,
    });
    return;
  }

  const order = await FoodOrderModel.findById(updateId).select('paymentStatus');
  if (!order || order.paymentStatus !== 'pending') {
    return;
  }
  await FoodOrderModel.findByIdAndUpdate(updateId, {
    paymentStatus: 'paid',
    paymentId,
  });
};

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

    if (type === 'reservation') {
      const reservation = mongoose.Types.ObjectId.isValid(entityId)
        ? await ReservationModel.findById(entityId)
        : await ReservationModel.findOne({ _id: new mongoose.Types.ObjectId(entityId) });
      if (!reservation) {
        throw new AppError('Reservation not found', 404);
      }
      if (reservation.status !== 'pending_payment') {
        throw new AppError('Reservation is not in pending payment status', 400);
      }
    } else if (type === 'session') {
      const session = mongoose.Types.ObjectId.isValid(entityId)
        ? await SessionModel.findById(entityId)
        : await SessionModel.findOne({ _id: new mongoose.Types.ObjectId(entityId) });
      if (!session) {
        throw new AppError('Session not found', 404);
      }
    } else if (type === 'order') {
      const order = mongoose.Types.ObjectId.isValid(entityId)
        ? await FoodOrderModel.findById(entityId)
        : await FoodOrderModel.findOne({ _id: new mongoose.Types.ObjectId(entityId) });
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
      await SessionModel.findByIdAndUpdate(entityId, {
        razorpayOrderId: order.id,
      });
    } else if (type === 'order') {
      await FoodOrderModel.findByIdAndUpdate(entityId, {
        razorpayOrderId: order.id,
      });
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
      const reservation = await ReservationModel.findById(entityId).populate('activityId');
      if (!reservation) {
        throw new AppError('Reservation not found', 404);
      }

      if (reservation.status !== 'pending_payment') {
        throw new AppError('Reservation is not in pending payment status', 400);
      }

      const unit = await ActivityUnitModel.findById(reservation.unitId);
      const isUnitAvailable = unit && unit.status === 'available';

      if (isUnitAvailable) {
        reservation.status = 'payment_confirmed';
        reservation.paymentId = razorpay_payment_id;
        reservation.confirmedAt = new Date();
        await reservation.save();

        await redisUtils.delete(`reservation:${reservation._id}`);

        const activityIdForLookup = (reservation.activityId as any)?._id || reservation.activityId;
        const activity = await ActivityModel.findById(activityIdForLookup);
        if (!activity) {
          throw new AppError('Activity not found', 404);
        }

        const actualStartTime = new Date();
        const endTime = new Date(actualStartTime.getTime() + reservation.durationMinutes * 60 * 1000);

        const session = await SessionModel.create({
          reservationId: reservation._id,
          activityId: activity._id,
          activityType: activity.type,
          unitId: reservation.unitId,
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
          qrContext: reservation.qrContext,
          paymentStatus: 'paid',
        });

        await ActivityUnitModel.findByIdAndUpdate(reservation.unitId, {
          status: 'occupied',
        });

        // Initialize Redis state immediately for sync
        await redisUtils.setSessionState(session._id.toString(), {
          status: 'active',
          started_at: actualStartTime.getTime().toString(),
          elapsed_seconds: '0',
        });

        const queueEntry = await WaitingQueueModel.findOne({
          reservationId: reservation._id,
          status: 'waiting',
        });

        if (queueEntry) {
          queueEntry.status = 'assigned';
          queueEntry.assignedAt = actualStartTime;
          queueEntry.sessionId = session._id;
          await queueEntry.save();
        }

        const { getIO, notifyCustomerByPhone } = await import('../websocket/server.js');
        const io = getIO() as any;
        if (io) {
          notifyCustomerByPhone(reservation.customerPhone, 'session_started', {
            session_id: session._id.toString(),
            reservation_id: reservation._id.toString(),
            activity_id: activity._id.toString(),
            start_time: session.startTime.toISOString(),
          });

          // Instantly update admin panel
          io.of('/admin').emit('queue_updated', {
            action: 'assigned',
            entryId: reservation._id.toString(),
            type: 'reservation',
            sessionId: session._id.toString()
          });

          io.of('/admin').emit('payment_completed', {
            type: 'reservation',
            reservationId: entityId,
            status: 'active',
            message: 'Payment verified. Session started.',
          });
        }

        broadcastSessionEvent('booking_confirmed', {
          reservation_id: reservation._id.toString(),
          session_id: session._id.toString(),
        });
        broadcastAvailabilityChange(reservation.activityId.toString(), 'occupied');

        res.json({
          success: true,
          message: 'Payment verified. Session started.',
          sessionId: session._id.toString(),
          reservationId: reservation._id.toString(),
          queued: false,
        });
        return;
      } else {
        await addToWaitingQueue(
          entityId,
          reservation.activityId.toString(),
          reservation.customerName,
          reservation.customerPhone,
          reservation.durationMinutes,
          reservation.amount,
          razorpay_payment_id,
          'paid',
          reservation.qrContext
        );

        reservation.status = 'payment_confirmed';
        reservation.paymentId = razorpay_payment_id;
        reservation.confirmedAt = new Date();
        await reservation.save();

        await redisUtils.delete(`reservation:${reservation._id}`);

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
      const updateId = mongoose.Types.ObjectId.isValid(entityId)
        ? entityId
        : new mongoose.Types.ObjectId(entityId);

      const session = await SessionModel.findById(updateId);
      if (!session) {
        throw new AppError('Session not found', 404);
      }

      await SessionModel.findByIdAndUpdate(updateId, {
        paymentStatus: 'paid',
        paymentId: razorpay_payment_id,
      });

      res.json({ success: true, message: 'Session payment verified' });
    } else if (type === 'order') {
      const updateId = mongoose.Types.ObjectId.isValid(entityId)
        ? entityId
        : new mongoose.Types.ObjectId(entityId);

      const order = await FoodOrderModel.findById(updateId);
      if (!order) {
        throw new AppError('Order not found', 404);
      }

      await FoodOrderModel.findByIdAndUpdate(updateId, {
        paymentStatus: 'paid',
        paymentId: razorpay_payment_id,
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
      const reservation = await ReservationModel.findById(entityId);
      if (!reservation) {
        throw new AppError('Reservation not found', 404);
      }

      if (reservation.status !== 'pending_payment') {
        throw new AppError('Reservation is not in pending payment status', 400);
      }

      reservation.status = 'pending_approval';
      reservation.paymentId = 'offline';
      await reservation.save();

      await redisUtils.delete(`reservation:${reservation._id}`);

      const { getIO } = await import('../websocket/server.js');
      const io = getIO() as SocketIOServer | null;
      if (io) {
        (io as any).of('/admin').emit('pending_approval', {
          type: 'reservation',
          reservationId: reservation._id.toString(),
          customerName: reservation.customerName,
          customerPhone: reservation.customerPhone,
          amount: reservation.amount,
          durationMinutes: reservation.durationMinutes,
          activityId: reservation.activityId.toString(),
          message: 'Cash payment requires admin approval',
          timestamp: new Date().toISOString(),
        });
      }

      res.json({
        success: true,
        message: 'Payment recorded. Waiting for admin approval to assign system.',
        requiresApproval: true,
        reservationId: reservation._id.toString(),
      });
      return;
    } else if (type === 'session') {
      const session = mongoose.Types.ObjectId.isValid(entityId)
        ? await SessionModel.findById(entityId)
        : await SessionModel.findOne({ _id: new mongoose.Types.ObjectId(entityId) });

      if (!session) {
        throw new AppError('Session not found', 404);
      }

      const updateId = mongoose.Types.ObjectId.isValid(entityId)
        ? entityId
        : new mongoose.Types.ObjectId(entityId);

      await SessionModel.findByIdAndUpdate(updateId, {
        paymentStatus: 'offline',
      });

      res.json({ success: true, message: 'Session marked as paid offline' });
    } else if (type === 'order') {
      const order = mongoose.Types.ObjectId.isValid(entityId)
        ? await FoodOrderModel.findById(entityId)
        : await FoodOrderModel.findOne({ _id: new mongoose.Types.ObjectId(entityId) });

      if (!order) {
        throw new AppError('Order not found', 404);
      }

      const updateId = mongoose.Types.ObjectId.isValid(entityId)
        ? entityId
        : new mongoose.Types.ObjectId(entityId);

      await FoodOrderModel.findByIdAndUpdate(updateId, {
        paymentStatus: 'offline',
      });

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
