import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { withClaimedUnit } from '../lib/units.js';
import { paidOnline, pickFreeUnit, releaseUnitIfIdle, renumberQueue, startReservationOnUnit } from '../lib/stations.js';
import { processWaitingQueue } from '../lib/queueManager.js';
import { AppError } from '../middleware/errorHandler.js';
import { redisUtils } from '../config/redis.js';
import { getStartOfBusinessDay } from '../lib/dateUtils.js';

export const getQueue = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { service } = req.query;

    const pendingReservations = await prisma.reservation.findMany({
      // Not 'pending_payment': those players are still in online checkout, not waiting at the counter.
      where: { status: { in: ['pending_approval', 'payment_confirmed'] } },
      include: {
        activity: true,
        unit: true,
        sessions: { where: { status: { in: ['active', 'scheduled', 'paused'] } }, take: 1 },
        queueEntries: { where: { status: 'assigned' }, take: 1 },
      },
      orderBy: { createdAt: 'asc' },
    });

    type PendingReservation = (typeof pendingReservations)[number];
    const reservationsWithoutActiveSessions: PendingReservation[] = [];
    const assignedReservations: { reservation: PendingReservation; session: PendingReservation['sessions'][number] | null }[] = [];

    for (const reservation of pendingReservations) {
      const activeSession = reservation.sessions[0] ?? null;
      const queueEntry = reservation.queueEntries[0] ?? null;

      if (activeSession || queueEntry) {
        assignedReservations.push({ reservation, session: activeSession });
      } else if (reservation.status === 'pending_approval' || !activeSession) {
        reservationsWithoutActiveSessions.push(reservation);
      }
    }


    const pendingOrders = await prisma.foodOrder.findMany({
      where: {
        status: { in: ['pending', 'preparing', 'ready'] },
        paymentStatus: { in: ['pending', 'paid', 'offline'] },
      },
      include: { items: { include: { menuItem: { select: { name: true } } } } },
      orderBy: { createdAt: 'asc' },
    });

    const reservationQueue = reservationsWithoutActiveSessions.map((reservation, index) => {
      const activity = reservation.activity;
      const unit = reservation.unit;

      const serviceType = mapActivityTypeToServiceType(activity?.type || '');

      const queueStatus = reservation.status === 'pending_approval'
        ? ('pending' as const)
        : reservation.status === 'payment_confirmed'
          ? ('waiting' as const)
          : ('waiting' as const);

      return {
        id: reservation.id,
        name: reservation.customerName,
        phone: reservation.customerPhone,
        service: serviceType,
        joinedAt: reservation.createdAt,
        status: queueStatus,
        position: index + 1,
        type: 'reservation',
        activityName: activity?.name || 'Unknown Activity',
        unitName: unit?.name || 'Unknown Unit',
        amount: reservation.amount,
        expiresAt: reservation.expiresAt,
        reservationStatus: reservation.status,
        reservationId: reservation.id,
        paymentStatus: reservation.status === 'pending_approval' ? 'offline' :
          reservation.status === 'payment_confirmed' ? 'paid' : 'pending',
      };
    });

    const assignedQueue = assignedReservations.map(({ reservation, session }, index) => {
      const activity = reservation.activity;
      const unit = reservation.unit;

      const serviceType = mapActivityTypeToServiceType(activity?.type || '');

      return {
        id: reservation.id,
        name: reservation.customerName,
        phone: reservation.customerPhone,
        service: serviceType,
        joinedAt: reservation.createdAt,
        status: 'assigned' as const,
        position: reservationQueue.length + index + 1,
        type: 'reservation',
        activityName: activity?.name || 'Unknown Activity',
        unitName: unit?.name || 'Unknown Unit',
        amount: reservation.amount,
        expiresAt: reservation.expiresAt,
        reservationStatus: 'payment_confirmed',
        reservationId: reservation.id,
        sessionId: session?.id,
        paymentStatus: 'paid',
      };
    });

    const orderQueue = pendingOrders.map((order, index) => {
      const queueStatus = (order.status === 'preparing' || order.status === 'ready')
        ? ('next' as const)
        : ('waiting' as const);

      return {
        id: order.id,
        name: order.customerName,
        phone: order.customerPhone,
        service: 'general' as const,
        joinedAt: order.createdAt,
        status: queueStatus,
        position: reservationQueue.length + assignedQueue.length + index + 1,
        type: 'order',
        itemCount: order.items?.length || 0,
        amount: order.totalAmount || 0,
        items: order.items.map(({ menuItem, ...item }) => ({ ...item, name: menuItem?.name })),
        orderStatus: order.status,
        paymentStatus: order.paymentStatus,
      };
    });

    let allQueue = [...reservationQueue, ...assignedQueue, ...orderQueue];

    if (service && service !== 'all') {
      allQueue = allQueue.filter(entry => entry.service === service);
    }

    allQueue = allQueue.map((entry, index) => ({
      ...entry,
      position: index + 1,
    }));

    res.json({
      queue: allQueue,
      stats: {
        total: allQueue.length,
        waiting: allQueue.filter(e => e.status === 'waiting').length,
        pending: allQueue.filter(e => e.status === 'pending').length,
        next: allQueue.filter(e => e.status === 'next').length,
        serving: 0,
        byService: {
          playstation: allQueue.filter(e => e.service === 'playstation').length,
          snooker: allQueue.filter(e => e.service === 'snooker').length,
          racing: allQueue.filter(e => e.service === 'racing').length,
          general: allQueue.filter(e => e.service === 'general').length,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getStations = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { type } = req.query;

    const units = await prisma.activityUnit.findMany({
      include: { activity: true },
      orderBy: { name: 'asc' },
    });

    const activeSessions = await prisma.session.findMany({ where: { status: 'active' } });

    const unitSessionMap = new Map<string, (typeof activeSessions)[number]>();
    activeSessions.forEach(session => {
      unitSessionMap.set(session.unitId, session);
    });

    const stations = units
      .filter(unit => {
        if (!type || type === 'all') return true;
        const serviceType = mapActivityTypeToServiceType(unit.activity?.type || '');
        return serviceType === type;
      })
      .map(unit => {
        const activity = unit.activity;
        const session = unitSessionMap.get(unit.id);
        const serviceType = mapActivityTypeToServiceType(activity?.type || '');

        return {
          id: unit.id,
          name: unit.name,
          type: serviceType,
          status: unit.status === 'occupied' ? 'occupied' : 'available',
          currentCustomer: session
            ? {
              name: session.customerName,
              phone: session.customerPhone,
              startTime: session.actualStartTime || session.startTime,
            }
            : undefined,
          rate: activity?.baseRate || 0,
        };
      });

    res.json({ stations });
  } catch (error) {
    next(error);
  }
};

export const getQueueStats = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const businessDayStart = getStartOfBusinessDay();

    const activeSessions = await prisma.session.count({ where: { status: 'active' } });

    const pendingReservations = await prisma.reservation.count({ where: { status: 'pending_payment' } });

    const pendingOrders = await prisma.foodOrder.count({
      where: { status: { in: ['pending', 'preparing', 'ready'] } },
    });

    const todaySessions = await prisma.session.findMany({
      where: { createdAt: { gte: businessDayStart }, paymentStatus: { in: ['paid', 'offline'] } },
      select: { finalAmount: true, amount: true, baseAmount: true },
    });
    const todayOrders = await prisma.foodOrder.findMany({
      where: { createdAt: { gte: businessDayStart }, paymentStatus: { in: ['paid', 'offline'] } },
      select: { totalAmount: true },
    });

    const sessionRevenue = todaySessions.reduce(
      (sum, session) => sum + (session.finalAmount || session.amount || session.baseAmount || 0),
      0
    );

    const orderRevenue = todayOrders.reduce(
      (sum, order) => sum + (order.totalAmount || 0),
      0
    );

    const todayRevenue = sessionRevenue + orderRevenue;

    const servedToday = await prisma.session.count({
      where: { status: 'ended', actualEndTime: { gte: businessDayStart } },
    });

    const inQueue = pendingReservations + pendingOrders;

    res.json({
      activeNow: activeSessions,
      todayRevenue,
      servedToday,
      inQueue,
      avgWaitTime: 15,
    });
  } catch (error) {
    next(error);
  }
};

export const assignQueueEntry = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id, entryId, type } = req.body;
    const targetId = id || entryId; // Support both parameter names

    if (!targetId || !type) {
      throw new AppError('Entry ID and type are required', 400);
    }

    let result: any = {};

    if (type === 'reservation') {
      const reservation = await prisma.reservation.findUnique({
        where: { id: targetId },
        include: { activity: true },
      });

      if (!reservation) {
        throw new AppError('Reservation not found', 404);
      }

      if (reservation.status === 'pending_payment') {
        // Still paying online: giving them a station now would start an unpaid session (and a paid one later).
        throw new AppError("This player is still paying online. They'll appear here once paid, or ask them to pay at the counter.", 400);
      }
      if (reservation.status !== 'pending_approval' && reservation.status !== 'payment_confirmed') {
        throw new AppError('This booking was already completed or cancelled.', 400);
      }

      const existingSession = await prisma.session.findFirst({
        where: { reservationId: reservation.id, status: { in: ['active', 'scheduled', 'paused'] } },
      });
      if (existingSession) {
        res.json({ success: true, message: 'Already playing', sessionId: existingSession.id, reservationId: reservation.id });
        return;
      }

      const unit = await pickFreeUnit(reservation.activityId, req.body?.unitId || reservation.unitId);
      if (!unit) throw new AppError('No station of this activity is free right now.', 409);

      // Paid online stays "paid". Anyone else hasn't paid yet: the counter collects when the session is billed.
      const session = await startReservationOnUnit(reservation, unit.id, paidOnline(reservation) ? 'paid' : 'pending');
      const activityId = reservation.activityId;

      result = {
        type: 'reservation',
        reservationId: reservation.id,
        sessionId: session.id,
        customerPhone: reservation.customerPhone,
        message: 'Reservation confirmed and session started',
      };

      const { getIO, notifyCustomerByPhone, notifyCustomerById, toAdmins } = await import('../websocket/server.js');
      const io = getIO();

      notifyCustomerByPhone(reservation.customerPhone, 'session_started', {
        session_id: session.id,
        reservation_id: reservation.id,
        activity_id: activityId,
        start_time: session.startTime.toISOString(),
      });

      notifyCustomerByPhone(reservation.customerPhone, 'booking_status_update', {
        type: 'reservation',
        reservationId: reservation.id,
        sessionId: session.id,
        status: 'confirmed',
        message: 'Your booking has been confirmed! Your session has started.',
        timestamp: new Date().toISOString(),
      });

      notifyCustomerById(reservation.id, 'reservation', 'booking_status_update', {
        type: 'reservation',
        reservationId: reservation.id,
        sessionId: session.id,
        status: 'confirmed',
        message: 'Your booking has been confirmed! Your session has started.',
        timestamp: new Date().toISOString(),
      });

      if (io) {
        toAdmins(io)?.emit('queue_updated', { action: 'assigned', entryId: targetId, type });
      }

    } else if (type === 'order') {
      const existingOrder = await prisma.foodOrder.findUnique({ where: { id: targetId } });

      if (!existingOrder) {
        throw new AppError('Order not found', 404);
      }
      const order = { ...existingOrder };

      if (order.status === 'cancelled' || order.status === 'served') {
        throw new AppError(`Order is already ${order.status}`, 400);
      }

      let statusMessage = '';
      if (order.status === 'pending') {
        order.status = 'preparing';
        statusMessage = 'Order is now being prepared';
      } else if (order.status === 'preparing') {
        order.status = 'ready';
        statusMessage = 'Order is ready for pickup';
      } else if (order.status === 'ready') {
        order.status = 'served';
        statusMessage = 'Order has been served';
      }
      await prisma.foodOrder.update({ where: { id: order.id }, data: { status: order.status } });

      result = {
        type: 'order',
        orderId: order.id,
        customerPhone: order.customerPhone,
        message: statusMessage || 'Order status updated',
        orderStatus: order.status,
      };

      const { getIO, notifyCustomerByPhone, notifyCustomerById, toAdmins } = await import('../websocket/server.js');
      const io = getIO();

      const customerMessage = order.status === 'preparing'
        ? 'Your order is now being prepared!'
        : order.status === 'ready'
          ? 'Your order is ready for pickup!'
          : 'Your order has been served!';

      notifyCustomerByPhone(order.customerPhone, 'order_status_update', {
        type: 'order',
        orderId: order.id,
        status: order.status,
        message: customerMessage,
        timestamp: new Date().toISOString(),
      });

      notifyCustomerById(order.id, 'order', 'order_status_update', {
        type: 'order',
        orderId: order.id,
        status: order.status,
        message: customerMessage,
        timestamp: new Date().toISOString(),
      });

      if (io) {
        toAdmins(io)?.emit('queue_updated', { action: 'assigned', entryId: targetId, type });
      }

    } else if (type === 'session') {
      const existing = await prisma.session.findUnique({ where: { id: targetId } });

      if (!existing) {
        throw new AppError('Session not found', 404);
      }

      if (existing.status === 'active') {
        throw new AppError('Session is already active', 400);
      }

      const session = await prisma.session.update({
        where: { id: existing.id },
        data: { status: 'active', actualStartTime: new Date() },
      });
      const actualStartTime = session.actualStartTime!;

      await prisma.activityUnit.update({ where: { id: session.unitId }, data: { status: 'occupied' } });

      if (session.reservationId) {
        await prisma.waitingQueue.updateMany({
          where: { reservationId: session.reservationId, status: 'waiting' },
          data: { status: 'assigned', assignedAt: new Date(), sessionId: session.id },
        });
      }

      result = {
        type: 'session',
        sessionId: session.id,
        customerPhone: session.customerPhone,
        message: 'Session activated',
      };

      const { getIO, notifyCustomerByPhone, notifyCustomerById, toAdmins } = await import('../websocket/server.js');
      const io = getIO();

      notifyCustomerByPhone(session.customerPhone, 'session_started', {
        session_id: session.id,
        reservation_id: session.reservationId,
        activity_id: session.activityId,
        start_time: actualStartTime.toISOString(),
      });

      notifyCustomerByPhone(session.customerPhone, 'session_status_update', {
        type: 'session',
        sessionId: session.id,
        status: 'active',
        message: 'Your session has started!',
        timestamp: new Date().toISOString(),
      });

      notifyCustomerById(session.id, 'session', 'session_status_update', {
        type: 'session',
        sessionId: session.id,
        status: 'active',
        message: 'Your session has started!',
        timestamp: new Date().toISOString(),
      });

      if (io) {
        toAdmins(io)?.emit('queue_updated', { action: 'assigned', entryId: targetId, type });
      }
    } else {
      throw new AppError('Invalid entry type', 400);
    }

    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

export const removeQueueEntry = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id, entryId, type } = req.body;
    const targetId = id || entryId; // Support both parameter names

    if (!targetId || !type) {
      throw new AppError('Entry ID and type are required', 400);
    }

    let result: any = {};

    if (type === 'reservation') {
      const reservation = await prisma.reservation.findUnique({ where: { id: targetId } });

      if (!reservation) {
        throw new AppError('Reservation not found', 404);
      }

      await prisma.reservation.update({ where: { id: reservation.id }, data: { status: 'cancelled' } });
      await redisUtils.delete(`reservation:${reservation.id}`);

      // Off the waiting list too, and close the gap so everyone behind moves up.
      const { count: leftQueue } = await prisma.waitingQueue.updateMany({
        where: { reservationId: reservation.id, status: 'waiting' },
        data: { status: 'cancelled' },
      });
      if (leftQueue) await renumberQueue(reservation.activityId);

      // Only free the station if nobody is playing on it (it may belong to someone else by now).
      if (await releaseUnitIfIdle(reservation.unitId)) {
        await processWaitingQueue(reservation.activityId).catch(() => {});
      }

      result = {
        type: 'reservation',
        reservationId: reservation.id,
        customerPhone: reservation.customerPhone,
        message: 'Reservation cancelled',
      };

      const { getIO, notifyCustomerByPhone, notifyCustomerById, toAdmins } = await import('../websocket/server.js');
      const io = getIO();

      notifyCustomerByPhone(reservation.customerPhone, 'booking_status_update', {
        type: 'reservation',
        reservationId: reservation.id,
        status: 'cancelled',
        message: 'Your reservation has been cancelled.',
        timestamp: new Date().toISOString(),
      });

      notifyCustomerById(reservation.id, 'reservation', 'booking_status_update', {
        type: 'reservation',
        reservationId: reservation.id,
        status: 'cancelled',
        message: 'Your reservation has been cancelled.',
        timestamp: new Date().toISOString(),
      });

      if (io) {
        toAdmins(io)?.emit('queue_updated', { action: 'removed', entryId: targetId, type });
      }

    } else if (type === 'order') {
      const order = await prisma.foodOrder.findUnique({ where: { id: targetId } });

      if (!order) {
        throw new AppError('Order not found', 404);
      }

      await prisma.foodOrder.update({ where: { id: order.id }, data: { status: 'cancelled' } });

      result = {
        type: 'order',
        orderId: order.id,
        customerPhone: order.customerPhone,
        message: 'Order cancelled',
      };

      const { getIO, notifyCustomerByPhone, notifyCustomerById, toAdmins } = await import('../websocket/server.js');
      const io = getIO();

      notifyCustomerByPhone(order.customerPhone, 'order_status_update', {
        type: 'order',
        orderId: order.id,
        status: 'cancelled',
        message: 'Your order has been cancelled.',
        timestamp: new Date().toISOString(),
      });

      notifyCustomerById(order.id, 'order', 'order_status_update', {
        type: 'order',
        orderId: order.id,
        status: 'cancelled',
        message: 'Your order has been cancelled.',
        timestamp: new Date().toISOString(),
      });

      if (io) {
        toAdmins(io)?.emit('queue_updated', { action: 'removed', entryId: targetId, type });
      }

    } else if (type === 'session') {
      const session = await prisma.session.findUnique({ where: { id: targetId } });

      if (!session) {
        throw new AppError('Session not found', 404);
      }

      const actualEndTime = new Date();
      await prisma.session.update({
        where: { id: session.id },
        data: { status: 'ended', endTime: actualEndTime, actualEndTime },
      });

      const { redisUtils } = await import('../config/redis.js');
      await redisUtils.delete(`session:${session.id}`);

      await releaseUnitIfIdle(session.unitId);
      await processWaitingQueue(session.activityId).catch(() => {});
      if (session.reservationId) {
        await prisma.reservation.updateMany({
          where: { id: session.reservationId, status: 'payment_confirmed' },
          data: { status: 'completed' },
        });
      }

      result = {
        type: 'session',
        sessionId: session.id,
        customerPhone: session.customerPhone,
        message: 'Session ended',
      };

      const { getIO, notifyCustomerByPhone, notifyCustomerById, toAdmins } = await import('../websocket/server.js');
      const io = getIO();

      notifyCustomerByPhone(session.customerPhone, 'session_status_update', {
        type: 'session',
        sessionId: session.id,
        status: 'ended',
        message: 'Your session has been ended.',
        timestamp: new Date().toISOString(),
      });

      notifyCustomerById(session.id, 'session', 'session_status_update', {
        type: 'session',
        sessionId: session.id,
        status: 'ended',
        message: 'Your session has been ended.',
        timestamp: new Date().toISOString(),
      });

      if (io) {
        toAdmins(io)?.emit('queue_updated', { action: 'removed', entryId: targetId, type });
      }
    } else {
      throw new AppError('Invalid entry type', 400);
    }

    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

function mapActivityTypeToServiceType(activityType: string): 'playstation' | 'snooker' | 'racing' | 'general' {
  if (activityType.includes('playstation')) return 'playstation';
  if (activityType.includes('snooker')) return 'snooker';
  if (activityType.includes('racing')) return 'racing';
  return 'general';
}

