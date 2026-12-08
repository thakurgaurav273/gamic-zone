import cron from 'node-cron';
import { prisma } from '../config/database.js';
import { redisUtils } from '../config/redis.js';
import { broadcastTimerUpdate, broadcastSessionEvent } from '../websocket/server.js';
import { processWaitingQueue } from '../lib/queueManager.js';

cron.schedule('* * * * *', async () => {
  try {
    const now = new Date();
    const fiveMinutesAgo = new Date(now.getTime() - 5 * 60000);

    const sessionsToStart = await prisma.session.findMany({
      where: { status: 'scheduled', startTime: { lte: now, gte: fiveMinutesAgo } },
    });

    for (const session of sessionsToStart) {
      await prisma.session.update({
        where: { id: session.id },
        data: { status: 'active', actualStartTime: now },
      });

      if (session.reservationId) {
        await prisma.waitingQueue.updateMany({
          where: { reservationId: session.reservationId, status: 'waiting' },
          data: { status: 'assigned', assignedAt: now, sessionId: session.id },
        });
      }

      await redisUtils.setSessionState(session.id, {
        status: 'active',
        started_at: now.getTime().toString(),
        elapsed_seconds: '0',
      });

      const { getIO, notifyCustomerByPhone } = await import('../websocket/server.js');
      const io = getIO();
      if (io) {
        notifyCustomerByPhone(session.customerPhone, 'session_started', {
          session_id: session.id,
          reservation_id: session.reservationId,
          activity_id: session.activityId,
          start_time: now.toISOString(),
        });
      }

      broadcastSessionEvent('session_started', {
        session_id: session.id,
        activity_id: session.activityId,
        start_time: now.toISOString(),
      });

      console.log('✅ Auto-started session:', session.id);
    }
  } catch (error) {
    console.error('Error auto-starting sessions:', error);
  }
});

cron.schedule('*/30 * * * * *', async () => {
  try {
    const now = new Date();
    const sessionsToEnd = await prisma.session.findMany({
      where: { status: 'active', endTime: { lte: now } },
    });

    for (const session of sessionsToEnd) {
      await prisma.session.update({
        where: { id: session.id },
        data: { status: 'completed', endTime: now, actualEndTime: now },
      });

      if (session.reservationId) {
        await prisma.reservation.updateMany({
          where: { id: session.reservationId },
          data: { status: 'completed' },
        });
      }

      await redisUtils.delete(`session:${session.id}`);

      await prisma.activityUnit.updateMany({
        where: { id: session.unitId },
        data: { status: 'available' },
      });

      try {
        await processWaitingQueue(session.activityId);
      } catch (error) {
        console.error('Error processing waiting queue:', error);
      }

      broadcastSessionEvent('session_ended', {
        session_id: session.id,
        final_amount: session.finalAmount || session.baseAmount,
        actual_duration: session.durationMinutes,
      });

      console.log('✅ Auto-ended session:', session.id);
    }
  } catch (error) {
    console.error('Error auto-ending sessions:', error);
  }
});

cron.schedule('*/10 * * * * *', async () => {
  try {
    const activeSessions = await prisma.session.findMany({
      where: { status: { in: ['active', 'paused'] }, actualStartTime: { not: null } },
    });

    for (const session of activeSessions) {
      const startTime = new Date(session.actualStartTime!).getTime();
      const now = Date.now();
      const endTime = new Date(session.endTime).getTime();
      const isPaused = session.status === 'paused';

      let elapsed: number;
      let remaining: number;

      if (isPaused && session.currentPauseStart) {
        const pauseStart = new Date(session.currentPauseStart).getTime();
        elapsed = Math.floor((pauseStart - startTime) / 1000);
        remaining = Math.max(0, Math.floor((endTime - pauseStart) / 1000));
      } else {
        const totalPausedSeconds = (session.totalPausedDuration || 0) * 60;
        const totalElapsed = Math.floor((now - startTime) / 1000);
        elapsed = Math.max(0, totalElapsed - totalPausedSeconds);
        remaining = Math.max(0, Math.floor((endTime - now) / 1000));
      }

      await redisUtils.setSessionState(session.id, {
        status: session.status,
        started_at: startTime.toString(),
        elapsed_seconds: elapsed.toString(),
        is_paused: isPaused.toString(),
      });

      broadcastTimerUpdate(session.id, elapsed, remaining);
    }
  } catch (error) {
    console.error('Error broadcasting timers:', error);
  }
});

cron.schedule('* * * * *', async () => {
  try {
    const now = new Date();
    const toExpire = await prisma.reservation.findMany({
      where: { status: 'pending_payment', expiresAt: { lte: now } },
      select: { id: true, activityId: true },
    });

    if (toExpire.length > 0) {
      await prisma.reservation.updateMany({
        where: { id: { in: toExpire.map((r) => r.id) } },
        data: { status: 'expired' },
      });
      console.log(`✅ Expired ${toExpire.length} reservations`);

      for (const reservation of toExpire) {
        await redisUtils.delete(`reservation:${reservation.id}`);

        const { broadcastAvailabilityChange } = await import('../websocket/server.js');
        broadcastAvailabilityChange(reservation.activityId, 'available');
      }
    }
  } catch (error) {
    console.error('Error expiring reservations:', error);
  }
});

cron.schedule('* * * * *', async () => {
  try {
    const now = new Date();
    const fiveMinutesFromNow = new Date(now.getTime() + 5 * 60000);

    const sessions = await prisma.session.findMany({
      where: { status: 'active', endTime: { gte: now, lte: fiveMinutesFromNow } },
    });

    for (const session of sessions) {
      broadcastSessionEvent('session_ending_soon', {
        session_id: session.id,
        remaining_seconds: Math.floor((new Date(session.endTime).getTime() - now.getTime()) / 1000),
      });
    }
  } catch (error) {
    console.error('Error sending warnings:', error);
  }
});

cron.schedule('*/5 * * * *', async () => {
  try {
    const now = new Date();

    const expiredReservations = await prisma.reservation.findMany({
      where: {
        status: { in: ['expired', 'cancelled', 'payment_confirmed'] },
        updatedAt: { lt: new Date(now.getTime() - 60 * 60000) },
      },
      select: { id: true },
      take: 100,
    });

    for (const reservation of expiredReservations) {
      await redisUtils.delete(`reservation:${reservation.id}`);
    }

    const endedSessions = await prisma.session.findMany({
      where: {
        status: { in: ['ended', 'completed', 'cancelled'] },
        updatedAt: { lt: new Date(now.getTime() - 60 * 60000) },
      },
      select: { id: true },
      take: 100,
    });

    for (const session of endedSessions) {
      await redisUtils.delete(`session:${session.id}`);
    }

    if (expiredReservations.length > 0 || endedSessions.length > 0) {
      console.log(`✅ Cleaned up ${expiredReservations.length} reservation caches and ${endedSessions.length} session states`);
    }
  } catch (error) {
    console.error('Error cleaning up orphaned Redis keys:', error);
  }
});

console.log('✅ Cron jobs initialized');

