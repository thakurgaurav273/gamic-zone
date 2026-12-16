/**
 * Station hand-over rules shared by every way a player gets a station: online booking, counter walk-in,
 * cash approval and assigning someone from the waiting list. One place, so the counter and the app agree.
 */
import type { Reservation } from '@prisma/client';
import { prisma } from '../config/database.js';
import { redisUtils } from '../config/redis.js';
import { AppError } from '../middleware/errorHandler.js';
import { withClaimedUnit } from './units.js';

const RUNNING = ['active', 'paused', 'scheduled'];

/** The preferred station if it's free, else the first free station of the activity, else null. */
export async function pickFreeUnit(activityId: string, preferredUnitId?: string | null) {
  if (preferredUnitId) {
    const preferred = await prisma.activityUnit.findFirst({ where: { id: preferredUnitId, activityId, status: 'available' } });
    if (preferred) return preferred;
  }
  return prisma.activityUnit.findFirst({ where: { activityId, status: 'available' }, orderBy: { name: 'asc' } });
}

/**
 * Marks a station free again, but only if nothing is running on it. Stops a cancelled booking from freeing a
 * station somebody else is playing on.
 */
export async function releaseUnitIfIdle(unitId: string | null | undefined): Promise<boolean> {
  if (!unitId) return false;
  const running = await prisma.session.count({ where: { unitId, status: { in: RUNNING } } });
  if (running > 0) return false;
  const { count } = await prisma.activityUnit.updateMany({ where: { id: unitId, status: 'occupied' }, data: { status: 'available' } });
  return count === 1;
}

/** First person waiting for this activity, if any. */
export function nextInLine(activityId: string) {
  return prisma.waitingQueue.findFirst({
    where: { activityId, status: 'waiting' },
    orderBy: { position: 'asc' },
  });
}

/** Renumbers the waiting list 1..n after someone leaves it. */
export async function renumberQueue(activityId: string) {
  const entries = await prisma.waitingQueue.findMany({ where: { activityId, status: 'waiting' }, orderBy: { position: 'asc' }, select: { id: true, position: true } });
  for (let i = 0; i < entries.length; i++) {
    if (entries[i].position !== i + 1) await prisma.waitingQueue.update({ where: { id: entries[i].id }, data: { position: i + 1 } });
  }
}

/** Was this booking paid online (Razorpay) rather than at the counter? */
export const paidOnline = (r: Pick<Reservation, 'paymentId'>) =>
  Boolean(r.paymentId && !['offline', 'queue', 'admin_assigned'].includes(r.paymentId));

/**
 * Starts a booking on a station now: claims the station first (so a failure changes nothing), then creates the
 * session, confirms the booking, and takes it off the waiting list.
 */
export async function startReservationOnUnit(
  reservation: Reservation & { activity: { type: string } },
  unitId: string,
  paymentStatus: 'paid' | 'offline'
) {
  const now = new Date();
  const minutes = reservation.durationMinutes;
  const session = await withClaimedUnit(unitId, () =>
    prisma.session.create({
      data: {
        reservationId: reservation.id,
        accessTokenHash: reservation.accessTokenHash,
        customerId: reservation.customerId ?? null,
        activityId: reservation.activityId,
        activityType: reservation.activity.type,
        unitId,
        startTime: now,
        endTime: new Date(now.getTime() + minutes * 60_000),
        durationMinutes: minutes,
        duration: minutes,
        baseAmount: reservation.amount,
        amount: reservation.amount,
        players: reservation.players,
        priceDetails: reservation.priceDetails ?? undefined,
        status: 'active',
        actualStartTime: now,
        customerName: reservation.customerName,
        customerPhone: reservation.customerPhone,
        qrContext: reservation.qrContext ?? {},
        paymentStatus,
      },
    })
  );

  await prisma.reservation.update({
    where: { id: reservation.id },
    data: {
      status: 'payment_confirmed',
      unitId,
      confirmedAt: now,
      ...(paymentStatus === 'offline' && !paidOnline(reservation) ? { paymentId: 'offline' } : {}),
    },
  });
  await redisUtils.delete(`reservation:${reservation.id}`);
  await prisma.waitingQueue.updateMany({
    where: { reservationId: reservation.id, status: 'waiting' },
    data: { status: 'assigned', assignedAt: now, sessionId: session.id },
  });
  await renumberQueue(reservation.activityId);
  await redisUtils.setSessionState(session.id, { status: 'active', started_at: now.getTime().toString(), elapsed_seconds: '0' });
  return session;
}

/** 409 the counter can act on: someone is already waiting for this activity. */
export async function assertNobodyWaiting(activityId: string) {
  const head = await nextInLine(activityId);
  if (!head) return;
  const minutes = Math.max(1, Math.round((Date.now() - head.createdAt.getTime()) / 60_000));
  throw new AppError(`${head.customerName} is waiting for this (${minutes} min). Give them the station first.`, 409, 'queue_waiting', {
    waiting: { reservationId: head.reservationId, name: head.customerName, position: head.position, minutes },
  });
}
