import type { Session } from '@prisma/client';
import { prisma } from '../config/database.js';
import { redisUtils } from '../config/redis.js';

/**
 * Check-in hold for bookings made away from the venue.
 *
 * A booking paid without a venue QR (branch/zone/table) is "remote": the station is claimed at payment,
 * but the clock doesn't start until the customer checks in ("I'm here") or the hold runs out, whichever
 * comes first. Bookings made from a QR at the venue start immediately, as before.
 */
export const checkInWindowMinutes = (): number => {
  const n = Number(process.env.CHECKIN_WINDOW_MINUTES);
  return Number.isFinite(n) && n >= 5 && n <= 180 ? Math.round(n) : 30;
};

export const isAtVenue = (qrContext: unknown): boolean => {
  const qr = (qrContext ?? {}) as Record<string, unknown>;
  return Boolean(qr.branchId || qr.zoneId || qr.tableId);
};

/**
 * Starts a held (scheduled) session now. Atomic: only one caller wins, so a customer tap racing the
 * auto-start job can't start it twice. Full duration from now. Returns the started session, or null
 * when it wasn't scheduled any more.
 */
export async function activateScheduledSession(sessionId: string, how: 'check_in' | 'auto'): Promise<Session | null> {
  const current = await prisma.session.findUnique({ where: { id: sessionId } });
  if (!current || current.status !== 'scheduled') return null;

  const now = new Date();
  const minutes = current.durationMinutes ?? current.duration;
  const endTime = new Date(now.getTime() + minutes * 60_000);

  const { count } = await prisma.session.updateMany({
    where: { id: sessionId, status: 'scheduled' },
    data: { status: 'active', startTime: now, actualStartTime: now, endTime },
  });
  if (count === 0) return null;

  if (current.reservationId) {
    await prisma.waitingQueue.updateMany({
      where: { reservationId: current.reservationId, status: 'waiting' },
      data: { status: 'assigned', assignedAt: now, sessionId },
    });
  }

  await redisUtils.setSessionState(sessionId, {
    status: 'active',
    started_at: now.getTime().toString(),
    elapsed_seconds: '0',
  });

  const { getIO, notifyCustomerByPhone, broadcastSessionEvent, toAdmins } = await import('../websocket/server.js');
  const io = getIO() as any;
  if (io) {
    notifyCustomerByPhone(current.customerPhone, 'session_started', {
      session_id: sessionId,
      reservation_id: current.reservationId,
      activity_id: current.activityId,
      start_time: now.toISOString(),
      checked_in: how === 'check_in',
    });
    toAdmins(io)?.emit('session_checked_in', { sessionId, unitId: current.unitId, how, startTime: now.toISOString() });
  }
  broadcastSessionEvent('session_started', {
    session_id: sessionId,
    activity_id: current.activityId,
    start_time: now.toISOString(),
  });

  return prisma.session.findUnique({ where: { id: sessionId } });
}
