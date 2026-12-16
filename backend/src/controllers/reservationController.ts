import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../config/database.js';
import { issueGuestToken } from '../lib/guestAccess.js';
import { withClaimedUnit } from '../lib/units.js';
import { findActivityByIdOrType, findUnitByIdOrName } from '../lib/lookups.js';
import { AppError } from '../middleware/errorHandler.js';
import { redisUtils } from '../config/redis.js';
import { playersFrom, priceBooking, priceSnapshot } from '../lib/bookingPrice.js';
import { broadcastAvailabilityChange } from '../websocket/server.js';
import { resolveCustomer } from '../middleware/customerAuth.js';
import { bookingCustomer } from '../lib/bookingCustomer.js';
import { assertNobodyWaiting, nextInLine } from '../lib/stations.js';

export const createReservation = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { activityId, unitId, startTime, duration, customerName, customerPhone, qrContext } = req.body;
    if (!String(customerName ?? '').trim() || !/^\d{10}$/.test(String(customerPhone ?? ''))) {
      throw new AppError('Enter your name and 10-digit phone number.', 400);
    }

    const activity = await findActivityByIdOrType(String(activityId));

    if (!activity || !activity.enabled) {
      throw new AppError('Activity not found or disabled', 404);
    }

    // People already waiting for this activity get the next free station before new online bookings.
    try {
      await assertNobodyWaiting(activity.id);
    } catch {
      throw new AppError("People are already waiting for this. Join the queue and you'll be next after them.", 409, 'queue_waiting');
    }

    const unit = await findUnitByIdOrName(String(unitId), activity.id);

    if (!unit || unit.status !== 'available') {
      throw new AppError('Unit not available', 400);
    }

    const start = new Date(startTime || new Date());
    const end = new Date(start.getTime() + duration * 60000);

    if (duration < activity.minimumDuration) {
      throw new AppError(`Minimum duration is ${activity.minimumDuration} minutes`, 400);
    }

    const players = playersFrom(activity, req.body?.players);
    const priced = await priceBooking({ activity, unit, players, minutes: duration, start });
    const price = priced.amount;

    // One lock per unit (not per start time): overlapping windows with different start
    // times must serialise, or both pass the overlap check below.
    const lockKey = `lock:booking:unit:${unit.id}`;
    const lockValue = uuidv4();
    
    const lockAcquired = await redisUtils.acquireLock(lockKey, lockValue, 10);
    if (!lockAcquired) {
      throw new AppError('This slot is being booked by another customer. Please try again.', 409);
    }

    try {
      const conflicts = await prisma.session.count({
        where: {
          unitId: unit.id,
          status: { in: ['scheduled', 'active', 'paused'] },
          startTime: { lt: end },
          endTime: { gt: start },
        },
      });

      const pendingReservations = await prisma.reservation.count({
        where: {
          unitId: unit.id,
          status: { in: ['pending_payment', 'payment_confirmed'] },
          startTime: { lt: end },
          endTime: { gt: start },
        },
      });

      if (conflicts > 0 || pendingReservations > 0) {
        await redisUtils.releaseLock(lockKey);
        throw new AppError('This time slot is already booked', 409);
      }

      const expiresAt = new Date(Date.now() + 15 * 60000);
      const guest = issueGuestToken();
      const signedIn = await resolveCustomer(req);
      const reservation = await prisma.reservation.create({
        data: {
        accessTokenHash: guest.hash,
        ...bookingCustomer(signedIn, req.body?.customerEmail),
        activityId: activity.id,
        unitId: unit.id,
        startTime: start,
        endTime: end,
        durationMinutes: duration,
        amount: price,
        players,
        priceDetails: priceSnapshot(priced),
        status: 'pending_payment',
        customerName: customerName.trim(),
        customerPhone: customerPhone.replace(/\D/g, ''),
        qrContext: qrContext || {},
        expiresAt,
        },
      });

      await redisUtils.setCache(`reservation:${reservation.id}`, reservation, 900);

      await redisUtils.releaseLock(lockKey);

      broadcastAvailabilityChange(activity.id, 'pending');

      const { getIO, toAdmins } = await import('../websocket/server.js');
      const io = getIO();
      if (io) {
        toAdmins(io)?.emit('booking_created', {
          reservationId: reservation.id,
          activityId: activity.type,
          activityName: activity.name,
          customerName: reservation.customerName,
          customerPhone: reservation.customerPhone,
          amount: reservation.amount,
          duration: reservation.durationMinutes,
          qrContext: reservation.qrContext,
          timestamp: new Date().toISOString(),
        });
      }

      res.status(201).json({
        id: reservation.id,
        activityId: activity.type,
        unitId: unit.id,
        startTime: reservation.startTime,
        endTime: reservation.endTime,
        durationMinutes: reservation.durationMinutes,
        amount: reservation.amount,
        players: reservation.players,
        priceDetails: reservation.priceDetails,
        status: reservation.status,
        expiresAt: reservation.expiresAt,
        // Shown once; the customer's browser keeps it to control this booking later.
        accessToken: guest.token,
      });
    } catch (error) {
      await redisUtils.releaseLock(lockKey);
      throw error;
    }
  } catch (error) {
    next(error);
  }
};

export const confirmReservation = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { reservationId, paymentId, unitId } = req.body;

    const reservation = await prisma.reservation.findUnique({ where: { id: reservationId } });
    if (!reservation) {
      throw new AppError('Reservation not found', 404);
    }

    if (reservation.status !== 'pending_payment' && reservation.status !== 'pending_approval' && reservation.status !== 'payment_confirmed') {
      throw new AppError('Reservation is not in a valid state for confirmation', 400);
    }

    const activityIdForLookup = reservation.activityId;
    const activity = await prisma.activity.findUnique({ where: { id: activityIdForLookup } });
    if (!activity) {
      throw new AppError('Activity not found', 404);
    }

    let assignedUnitId: string | null = unitId || reservation.unitId;

    if (!assignedUnitId) {
      const { findAvailableUnit } = await import('../lib/queueManager.js');
      const availableUnit = await findAvailableUnit(activityIdForLookup);
      if (!availableUnit) {
        throw new AppError('No units available. Please wait for a unit to become available.', 400);
      }
      assignedUnitId = availableUnit.id;
    }

    const unit = await prisma.activityUnit.findUnique({ where: { id: assignedUnitId! } });
    if (!unit) {
      throw new AppError('Unit not found', 404);
    }
    if (unit.status !== 'available') {
      throw new AppError('Unit is not available', 400);
    }

    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { status: 'payment_confirmed', paymentId, unitId: unit.id, confirmedAt: new Date() },
    });

    await redisUtils.delete(`reservation:${reservation.id}`);

    const startTime = new Date();
    const endTime = new Date(startTime.getTime() + reservation.durationMinutes * 60 * 1000);

    const session = await withClaimedUnit(unit.id, () => prisma.session.create({
      data: {
      reservationId: reservation.id,
      accessTokenHash: reservation.accessTokenHash,
      customerId: reservation.customerId ?? null,
      activityId: activity.id,
      activityType: activity.type,
      unitId: unit.id,
      startTime,
      endTime,
      durationMinutes: reservation.durationMinutes,
      duration: reservation.durationMinutes,
      baseAmount: reservation.amount,
      amount: reservation.amount,
      players: reservation.players,
      priceDetails: reservation.priceDetails ?? undefined,
      status: 'active',
      actualStartTime: startTime,
      customerName: reservation.customerName,
      customerPhone: reservation.customerPhone,
      qrContext: reservation.qrContext ?? {},
      paymentStatus: paymentId === 'offline' ? 'offline' : 'paid',
      },
    }));

    const queueEntry = await prisma.waitingQueue.findFirst({
      where: { reservationId: reservation.id, status: { in: ['waiting', 'processing'] } },
    });

    if (queueEntry) {
      await prisma.waitingQueue.update({
        where: { id: queueEntry.id },
        data: { status: 'assigned', assignedAt: new Date(), sessionId: session.id },
      });

      const { reorderQueuePositions } = await import('../lib/queueManager.js');
      await reorderQueuePositions(activityIdForLookup);
    }

    const { broadcastSessionEvent, getIO, notifyCustomerByPhone, toAdmins } = await import('../websocket/server.js');
    const io = getIO();
    if (io) {
      notifyCustomerByPhone(reservation.customerPhone, 'session_started', {
        session_id: session.id,
        reservation_id: reservation.id,
        activity_id: activity.id,
        start_time: session.startTime.toISOString(),
      });
    }

    broadcastSessionEvent('booking_confirmed', {
      reservation_id: reservation.id,
      session_id: session.id,
    });

    broadcastAvailabilityChange(reservation.activityId, 'occupied');

    res.json({
      reservationId: reservation.id,
      sessionId: session.id,
      status: 'confirmed',
    });
  } catch (error) {
    next(error);
  }
};

export const joinWaitingQueue = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { activityId, duration, customerName, customerPhone, qrContext } = req.body;
    // Joining the queue from a public endpoint is always "pay at counter" (needs staff approval).
    // Paid queue entries are created only by payment verification, never by client claims.
    const paymentStatus = 'offline' as const;
    const paymentId = 'queue';

    const activity = await findActivityByIdOrType(String(activityId));

    if (!activity || !activity.enabled) {
      throw new AppError('Activity not found or disabled', 404);
    }

    const availableUnits = await prisma.activityUnit.count({
      where: { activityId: activity.id, status: 'available' },
    });

    // Free stations are held for people already in line; only then can you join behind them.
    if (availableUnits > 0 && !(await nextInLine(activity.id))) {
      throw new AppError('Units are available. Please book directly.', 400);
    }

    if (duration < activity.minimumDuration) {
      throw new AppError(`Minimum duration is ${activity.minimumDuration} minutes`, 400);
    }

    // Queue joins have no station yet: priced without a station's extra.
    const players = playersFrom(activity, req.body?.players);
    const priced = await priceBooking({ activity, players, minutes: duration });
    const price = priced.amount;

    const guest = issueGuestToken();
    const signedIn = await resolveCustomer(req);
    const reservation = await prisma.reservation.create({
      data: {
      accessTokenHash: guest.hash,
      ...bookingCustomer(signedIn, req.body?.customerEmail),
      activityId: activity.id,
      unitId: null,
      startTime: new Date(),
      endTime: new Date(Date.now() + duration * 60000),
      durationMinutes: duration,
      amount: price,
      players,
      priceDetails: priceSnapshot(priced),
      status: paymentStatus === 'offline' ? 'pending_approval' : 'payment_confirmed',
      customerName: customerName.trim(),
      customerPhone: customerPhone.replace(/\D/g, ''),
      qrContext: qrContext || {},
      paymentId: paymentId || 'queue',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });

    const { addToWaitingQueue } = await import('../lib/queueManager.js');
    const queueEntry = await addToWaitingQueue(
      reservation.id,
      activity.id,
      customerName.trim(),
      customerPhone.replace(/\D/g, ''),
      duration,
      price,
      paymentId || 'queue',
      paymentStatus || 'offline',
      qrContext
    );

    const { getIO, notifyCustomerByPhone, toAdmins } = await import('../websocket/server.js');
    const io = getIO();
    if (io) {
      notifyCustomerByPhone(customerPhone.replace(/\D/g, ''), 'queue_joined', {
        reservationId: reservation.id,
        queuePosition: queueEntry.position,
        activityId: activity.id,
        activityName: activity.name,
        message: `You are #${queueEntry.position} in the waiting queue`,
        timestamp: new Date().toISOString(),
      });

      toAdmins(io)?.emit('queue_updated', {
        action: 'added',
        queueEntry,
      });
    }

    res.status(201).json({
      reservationId: reservation.id,
      queuePosition: queueEntry.position,
      activityId: activity.type,
      activityName: activity.name,
      amount: price,
      duration,
      status: 'waiting',
      accessToken: guest.token,
    });
  } catch (error) {
    next(error);
  }
};

export const exitWaitingQueue = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { reservationId } = req.body;

    const reservation = await prisma.reservation.findUnique({ where: { id: reservationId } });
    if (!reservation) {
      throw new AppError('Reservation not found', 404);
    }

    await prisma.waitingQueue.updateMany({
      where: { reservationId: reservation.id, status: 'waiting' },
      data: { status: 'cancelled' },
    });

    await prisma.reservation.update({ where: { id: reservation.id }, data: { status: 'cancelled' } });

    const { getIO, notifyCustomerByPhone, toAdmins } = await import('../websocket/server.js');
    const io = getIO();
    if (io) {
      notifyCustomerByPhone(reservation.customerPhone, 'queue_exited', {
        reservationId: reservation.id,
        message: 'You have exited the waiting queue',
        timestamp: new Date().toISOString(),
      });

      toAdmins(io)?.emit('queue_updated', {
        action: 'exited',
        reservationId: reservation.id,
        customerPhone: reservation.customerPhone,
      });
    }

    res.json({
      success: true,
      message: 'Exited waiting queue successfully',
    });
  } catch (error) {
    next(error);
  }
};

export const getReservation = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    const reservation = await prisma.reservation.findUnique({
      where: { id },
      include: {
        activity: { select: { type: true, name: true } },
        // The session this booking turned into once paid, so the app can open it from the booking.
        sessions: { select: { id: true, status: true }, orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });

    if (!reservation) {
      throw new AppError('Reservation not found', 404);
    }

    res.json({
      id: reservation.id,
      sessionId: reservation.sessions[0]?.id ?? null,
      sessionStatus: reservation.sessions[0]?.status ?? null,
      activityName: reservation.activity.name,
      activityId: reservation.activity.type,
      unitId: reservation.unitId,
      startTime: reservation.startTime,
      endTime: reservation.endTime,
      durationMinutes: reservation.durationMinutes,
      amount: reservation.amount,
      players: reservation.players,
      priceDetails: reservation.priceDetails ?? null,
      status: reservation.status,
      expiresAt: reservation.expiresAt,
      customerName: reservation.customerName,
      customerPhone: reservation.customerPhone,
      paymentId: reservation.paymentId,
      confirmedAt: reservation.confirmedAt,
    });
  } catch (error) {
    next(error);
  }
};

