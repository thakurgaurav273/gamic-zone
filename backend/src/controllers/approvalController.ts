import { bookingPaid } from '../lib/bookingEmails.js';
import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { withClaimedUnit } from '../lib/units.js';
import { AppError } from '../middleware/errorHandler.js';
import { redisUtils } from '../config/redis.js';
import { findAvailableUnit, processWaitingQueue, getQueueStatus } from '../lib/queueManager.js';
import { broadcastSessionEvent, broadcastAvailabilityChange } from '../websocket/server.js';

export const getPendingApprovals = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const reservations = await prisma.reservation.findMany({
      where: { status: 'pending_approval' },
      include: {
        activity: { select: { id: true, name: true, type: true } },
        unit: { select: { id: true, name: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(reservations.map(r => ({
      id: r.id,
      activityId: r.activityId,
      activity: r.activity,
      unitId: r.unitId,
      unit: r.unit,
      customerName: r.customerName,
      customerPhone: r.customerPhone,
      amount: r.amount,
      durationMinutes: r.durationMinutes,
      startTime: r.startTime,
      endTime: r.endTime,
      createdAt: r.createdAt,
      qrContext: r.qrContext,
    })));
  } catch (error) {
    next(error);
  }
};

export const approveCashPayment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { reservationId, unitId } = req.body;

    if (!reservationId) {
      throw new AppError('Reservation ID is required', 400);
    }

    const reservation = await prisma.reservation.findUnique({
      where: { id: reservationId },
      include: { activity: true },
    });

    if (!reservation) {
      throw new AppError('Reservation not found', 404);
    }

    const existingSession = await prisma.session.findFirst({
      where: { reservationId: reservation.id, status: { in: ['active', 'scheduled', 'paused'] } },
    });

    if (existingSession) {
      res.json({
        success: true,
        message: 'Reservation already approved and session is active',
        reservationId: reservation.id,
        sessionId: existingSession.id,
      });
      return;
    }

    if (reservation.status !== 'pending_approval') {
      throw new AppError('Reservation is not pending approval', 400);
    }

    let assignedUnitId: string | null = unitId || reservation.unitId;

    if (unitId) {
      const unit = await prisma.activityUnit.findUnique({ where: { id: unitId } });
      if (!unit) {
        throw new AppError('Unit not found', 404);
      }
      if (unit.status !== 'available') {
        throw new AppError('Unit is not available', 400);
      }
    } else {
      const availableUnit = await findAvailableUnit(reservation.activityId);
      if (!availableUnit) {
        throw new AppError('No units available for this activity', 400);
      }
      assignedUnitId = availableUnit.id;
    }

    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { status: 'payment_confirmed', unitId: assignedUnitId, paymentId: 'offline', confirmedAt: new Date() },
    });

    await redisUtils.delete(`reservation:${reservation.id}`);

    const activityId = reservation.activityId;
    const activityType = reservation.activity.type;

    if (!activityType) {
      throw new AppError('Activity type is required', 400);
    }

    const startTime = new Date();
    const endTime = new Date(startTime.getTime() + reservation.durationMinutes * 60 * 1000);

    const session = await withClaimedUnit(assignedUnitId!, () => prisma.session.create({
      data: {
      reservationId: reservation.id,
      accessTokenHash: reservation.accessTokenHash,
      customerId: reservation.customerId ?? null,
      activityId: activityId,
      activityType: activityType,
      unitId: assignedUnitId!,
      startTime,
      endTime,
      durationMinutes: reservation.durationMinutes,
      duration: reservation.durationMinutes,
      baseAmount: reservation.amount,
      amount: reservation.amount,
      status: 'active',
      actualStartTime: startTime,
      customerName: reservation.customerName,
      customerPhone: reservation.customerPhone,
      qrContext: reservation.qrContext ?? {},
      paymentStatus: 'offline',
      },
    }));

    await prisma.waitingQueue.updateMany({
      where: { reservationId: reservation.id, status: 'waiting' },
      data: { status: 'assigned', assignedAt: new Date(), sessionId: session.id },
    });

    await redisUtils.setSessionState(session.id, {
      status: 'active',
      started_at: startTime.getTime().toString(),
      elapsed_seconds: '0',
    });

    broadcastSessionEvent('booking_confirmed', {
      reservation_id: reservation.id,
      session_id: session.id,
    });

    broadcastAvailabilityChange(reservation.activityId, 'occupied');
    bookingPaid(session.id);

    const { getIO, notifyCustomerByPhone, toAdmins } = await import('../websocket/server.js');
    const io = getIO();
    if (io) {
      notifyCustomerByPhone(reservation.customerPhone, 'session_started', {
        session_id: session.id,
        reservation_id: reservation.id,
        activity_id: activityId,
        start_time: startTime.toISOString(),
      });

      notifyCustomerByPhone(reservation.customerPhone, 'booking_approved', {
        reservationId: reservation.id,
        sessionId: session.id,
        status: 'payment_confirmed',
        message: 'Your booking has been approved! Your session has started.',
        timestamp: new Date().toISOString(),
      });

      notifyCustomerByPhone(reservation.customerPhone, 'booking_status_update', {
        reservationId: reservation.id,
        sessionId: session.id,
        status: 'payment_confirmed',
        message: 'Your booking has been approved and session has started.',
        timestamp: new Date().toISOString(),
      });

      toAdmins(io)?.emit('approval_processed', {
        reservationId: reservation.id,
        sessionId: session.id,
        status: 'payment_confirmed',
        action: 'approved',
      });

      toAdmins(io)?.emit('queue_updated', {
        action: 'approved',
        reservationId: reservation.id,
        sessionId: session.id,
      });
    }

    res.json({
      success: true,
      message: 'Payment approved and session started',
      reservationId: reservation.id,
      sessionId: session.id,
    });
  } catch (error) {
    next(error);
  }
};

export const rejectCashPayment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { reservationId } = req.body;

    if (!reservationId) {
      throw new AppError('Reservation ID is required', 400);
    }

    const reservation = await prisma.reservation.findUnique({ where: { id: reservationId } });

    if (!reservation) {
      throw new AppError('Reservation not found', 404);
    }

    if (reservation.status !== 'pending_approval') {
      throw new AppError('Reservation is not pending approval', 400);
    }

    await prisma.reservation.update({ where: { id: reservation.id }, data: { status: 'cancelled' } });
    // Also drop any waiting-queue entry tied to this reservation
    await prisma.waitingQueue.updateMany({
      where: { reservationId: reservation.id, status: 'waiting' },
      data: { status: 'cancelled' },
    });

    await redisUtils.delete(`reservation:${reservation.id}`);

    const { getIO, notifyCustomerByPhone, toAdmins } = await import('../websocket/server.js');
    const io = getIO();
    if (io) {
      notifyCustomerByPhone(reservation.customerPhone, 'booking_rejected', {
        reservationId: reservation.id,
        status: 'rejected',
        message: 'Your booking request has been rejected. Please contact support.',
        timestamp: new Date().toISOString(),
      });

      toAdmins(io)?.emit('approval_processed', {
        reservationId: reservation.id,
        action: 'rejected',
      });
    }

    res.json({
      success: true,
      message: 'Payment rejected',
      reservationId: reservation.id,
    });
  } catch (error) {
    next(error);
  }
};

export const getWaitingQueue = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { activityId } = req.query;

    const queue = await prisma.waitingQueue.findMany({
      where: { status: 'waiting', ...(activityId ? { activityId: String(activityId) } : {}) },
      include: { activity: { select: { id: true, name: true, type: true } } },
      orderBy: { position: 'asc' },
    });

    res.json(queue.map(q => ({
      id: q.id,
      reservationId: q.reservationId,
      activityId: q.activityId,
      activity: q.activity,
      customerName: q.customerName,
      customerPhone: q.customerPhone,
      durationMinutes: q.durationMinutes,
      amount: q.amount,
      paymentStatus: q.paymentStatus,
      position: q.position,
      status: q.status,
      createdAt: q.createdAt,
      qrContext: q.qrContext,
    })));
  } catch (error) {
    next(error);
  }
};

export const processQueue = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { activityId } = req.body;

    if (!activityId) {
      throw new AppError('Activity ID is required', 400);
    }

    await processWaitingQueue(activityId);

    res.json({
      success: true,
      message: 'Queue processed',
    });
  } catch (error) {
    next(error);
  }
};

export const getQueueStatusByReservation = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { reservationId } = req.params;

    if (!reservationId) {
      throw new AppError('Reservation ID is required', 400);
    }

    const status = await getQueueStatus(reservationId);

    if (!status) {
      res.json({
        inQueue: false,
        message: 'Not in waiting queue',
      });
      return;
    }

    res.json({
      inQueue: true,
      ...status,
    });
  } catch (error) {
    next(error);
  }
};
