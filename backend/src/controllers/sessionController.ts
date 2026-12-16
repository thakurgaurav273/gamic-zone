import { activateScheduledSession } from '../lib/sessionStart.js';
import { resolveStaffUser } from '../middleware/auth.js';
import { assertNobodyWaiting, releaseUnitIfIdle } from '../lib/stations.js';
import { Request, Response, NextFunction } from 'express';
import { Session } from '@prisma/client';
import { prisma } from '../config/database.js';
import { issueGuestToken } from '../lib/guestAccess.js';
import { withClaimedUnit } from '../lib/units.js';
import { AppError } from '../middleware/errorHandler.js';
import { calculateActivityPrice, isPeakHour } from '../lib/pricing.js';
import { playersFrom, priceBooking, priceSnapshot } from '../lib/bookingPrice.js';
import { processWaitingQueue } from '../lib/queueManager.js';
import { findActivityByIdOrType, findUnitByIdOrName } from '../lib/lookups.js';
import { asChallenge, asPauseHistory, toJson, ChallengeData } from '../types/domain.js';

const sessionOr404 = async (id: string): Promise<Session> => {
  const session = await prisma.session.findUnique({ where: { id } });
  if (!session) {
    throw new AppError('Session not found', 404);
  }
  return session;
};

export const createSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { activityId, unitId, duration, qrContext } = req.body;
    const staff = await resolveStaffUser(req);
    // The counter may start a walk-in with no details; players booking themselves must give both.
    const customerName = String(req.body.customerName ?? '').trim() || (staff ? 'Walk-in' : '');
    const customerPhone = String(req.body.customerPhone ?? '').replace(/\D/g, '');
    if (!staff && (!customerName || customerPhone.length !== 10)) {
      throw new AppError('Enter your name and 10-digit phone number.', 400);
    }

    const activity = await findActivityByIdOrType(String(activityId));
    if (!activity) {
      throw new AppError('Activity not found', 404);
    }
    if (!activity.enabled) {
      throw new AppError('Activity is currently disabled', 400);
    }

    const unit = await findUnitByIdOrName(String(unitId), activity.id);
    if (!unit) {
      throw new AppError('Unit not found', 404);
    }
    if (unit.status !== 'available') {
      throw new AppError('Unit is not available', 400);
    }

    if (duration < activity.minimumDuration) {
      throw new AppError(`Minimum duration is ${activity.minimumDuration} minutes`, 400);
    }

    // Fairness: whoever is already waiting for this activity gets the next free station, unless the counter
    // deliberately overrides it.
    if (!(staff && req.body.skipQueue === true)) await assertNobodyWaiting(activity.id);

    // Someone may be paying online for this exact station right now.
    const payingOnline = await prisma.reservation.count({
      where: { unitId: unit.id, status: 'pending_payment', expiresAt: { gt: new Date() } },
    });
    if (payingOnline > 0) {
      throw new AppError(`${unit.name} is being booked online right now. Pick another station or try again in a few minutes.`, 409, 'paying_online');
    }

    // Counter only: was it paid up front? Otherwise it's collected when the session is billed.
    const paidAtCounter = staff && ['cash', 'upi', 'card'].includes(req.body.payment) ? String(req.body.payment) : null;

    const players = playersFrom(activity, req.body?.players);
    const priced = await priceBooking({ activity, unit, players, minutes: duration });
    const amount = priced.amount;
    const startTime = new Date();
    const endTime = new Date(startTime.getTime() + duration * 60 * 1000);

    const guest = issueGuestToken();
    const session = await withClaimedUnit(unit.id, () => prisma.session.create({
      data: {
        accessTokenHash: guest.hash,
        activityId: activity.id,
        activityType: activity.type,
        unitId: unit.id,
        customerName,
        customerPhone,
        startTime,
        endTime,
        duration,
        baseAmount: amount,
        amount,
        players,
        priceDetails: priceSnapshot(priced),
        qrContext: qrContext || {},
        ...(paidAtCounter ? { paymentStatus: 'offline', paymentId: paidAtCounter } : {}),
      },
    }));

    // A walk-in added at the counter starts now, not at the next run of the auto-start job.
    if (staff) {
      const started = await activateScheduledSession(session.id, 'check_in');
      if (started) Object.assign(session, started);
    }

    res.status(201).json({
      id: session.id,
      activityId: activity.type,
      activityType: session.activityType,
      unitId: session.unitId,
      customerName: session.customerName,
      customerPhone: session.customerPhone,
      startTime: session.startTime,
      endTime: session.endTime,
      duration: session.duration,
      totalAmount: session.amount,
      amount: session.amount,
      paymentStatus: session.paymentStatus,
      paymentId: session.paymentId,
      razorpayOrderId: session.razorpayOrderId,
      qrContext: session.qrContext,
      status: session.status,
      extended: session.extended,
      accessToken: guest.token,
    });
  } catch (error) {
    next(error);
  }
};

export const getSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const session = await prisma.session.findUnique({
      where: { id: req.params.id },
      include: { activity: { select: { type: true, name: true } }, unit: { select: { name: true, label: true } } },
    });

    if (!session) {
      throw new AppError('Session not found', 404);
    }

    res.json({
      id: session.id,
      activityId: session.activity?.type || session.activityType,
      activityType: session.activityType,
      unitId: session.unitId,
      customerName: session.customerName,
      customerPhone: session.customerPhone,
      startTime: session.startTime,
      endTime: session.endTime,
      duration: session.duration,
      totalAmount: session.amount,
      amount: session.amount,
      paymentStatus: session.paymentStatus,
      paymentId: session.paymentId,
      razorpayOrderId: session.razorpayOrderId,
      qrContext: session.qrContext,
      status: session.status,
      extended: session.extended,
      pauseHistory: asPauseHistory(session.pauseHistory),
      totalPausedDuration: session.totalPausedDuration || 0,
      currentPauseStart: session.currentPauseStart,
      actualStartTime: session.actualStartTime,
      activityName: session.activity?.name ?? null,
      unitName: session.unit?.name ?? null,
      unitLabel: session.unit?.label ?? null,
      players: session.players,
      priceDetails: session.priceDetails ?? null,
      // Held for check-in: the clock starts on check-in, or automatically at checkInBy.
      checkInBy: session.status === 'scheduled' ? session.startTime : null,
    });
  } catch (error) {
    next(error);
  }
};

/** POST /api/sessions/:id/check-in: the customer is at the venue; start their time now. Idempotent. */
export const checkInSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const existing = await prisma.session.findUnique({ where: { id: req.params.id }, select: { status: true } });
    if (!existing) throw new AppError('Session not found', 404);
    if (existing.status === 'active' || existing.status === 'paused') {
      res.json({ success: true, alreadyStarted: true });
      return;
    }
    if (existing.status !== 'scheduled') {
      throw new AppError('This session has already finished.', 400);
    }
    const { activateScheduledSession } = await import('../lib/sessionStart.js');
    const started = await activateScheduledSession(req.params.id, 'check_in');
    res.json({ success: true, alreadyStarted: !started, startTime: started?.startTime ?? null, endTime: started?.endTime ?? null });
  } catch (error) {
    next(error);
  }
};

export const getActiveSessions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const limit = parseInt(req.query.limit as string) || 100;
    const sessions = await prisma.session.findMany({
      where: { status: { in: ['active', 'paused', 'scheduled'] } },
      include: { activity: true, unit: true },
      orderBy: { startTime: 'desc' },
      take: limit,
    });

    res.json(
      sessions.map((s) => ({
        id: s.id,
        activityId: s.activity?.type || s.activityId || s.activityType,
        activityType: s.activityType,
        activityName: s.activity?.name,
        unitId: s.unitId,
        unitName: s.unit?.name,
        customerName: s.customerName,
        customerPhone: s.customerPhone,
        startTime: s.startTime,
        endTime: s.endTime,
        actualStartTime: s.actualStartTime,
        duration: s.durationMinutes || s.duration,
        totalAmount: s.amount,
        amount: s.amount,
        paymentStatus: s.paymentStatus,
        paymentId: s.paymentId,
        razorpayOrderId: s.razorpayOrderId,
        qrContext: s.qrContext,
        status: s.status,
        extended: s.extended,
        pauseHistory: asPauseHistory(s.pauseHistory),
        totalPausedDuration: s.totalPausedDuration || 0,
        currentPauseStart: s.currentPauseStart,
        reservationId: s.reservationId,
        unitLabel: s.unit?.label ?? null,
        players: s.players,
      }))
    );
  } catch (error) {
    next(error);
  }
};

export const getAllSessions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const limit = parseInt(req.query.limit as string) || 100;
    const offset = parseInt(req.query.offset as string) || 0;
    const status = req.query.status as string;

    const where = status ? { status } : { status: { notIn: ['scheduled', 'cancelled'] } };

    const [sessions, total] = await Promise.all([
      prisma.session.findMany({
        where,
        include: { activity: { select: { type: true, name: true } }, unit: { select: { name: true, label: true } } },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.session.count({ where }),
    ]);

    res.json({
      sessions: sessions.map((s) => ({
        id: s.id,
        activityId: s.activity?.type || s.activityType,
        activityType: s.activityType,
        activityName: s.activity?.name ?? null,
        unitId: s.unitId,
        unitName: s.unit?.name ?? null,
        customerName: s.customerName,
        customerPhone: s.customerPhone,
        startTime: s.startTime,
        endTime: s.endTime,
        actualStartTime: s.actualStartTime,
        actualEndTime: s.actualEndTime,
        duration: s.duration,
        totalAmount: s.finalAmount || s.amount || 0,
        amount: s.amount || 0,
        finalAmount: s.finalAmount,
        paymentStatus: s.paymentStatus,
        paymentId: s.paymentId,
        razorpayOrderId: s.razorpayOrderId,
        qrContext: s.qrContext,
        status: s.status,
        extended: s.extended,
        pauseHistory: asPauseHistory(s.pauseHistory),
        totalPausedDuration: s.totalPausedDuration || 0,
        currentPauseStart: s.currentPauseStart,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      })),
      total,
      limit,
      offset,
    });
  } catch (error) {
    next(error);
  }
};

export const extendSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const { additionalMinutes } = req.body;

    if (!additionalMinutes || additionalMinutes < 1) {
      throw new AppError('Additional minutes must be at least 1', 400);
    }

    const session = await sessionOr404(id);
    if (session.status !== 'active') {
      throw new AppError('Session is not active', 400);
    }

    const activity = await prisma.activity.findUnique({ where: { id: session.activityId } });
    if (!activity) {
      throw new AppError('Activity not found', 404);
    }

    // Extra time at today's rate card, for the same players and station.
    const unit = await prisma.activityUnit.findUnique({ where: { id: session.unitId } });
    const additionalAmount = (await priceBooking({ activity, unit, players: session.players, minutes: additionalMinutes })).amount;

    const extended = await prisma.session.update({
      where: { id },
      data: {
        endTime: new Date(session.endTime.getTime() + additionalMinutes * 60 * 1000),
        duration: session.duration + additionalMinutes,
        durationMinutes: (session.durationMinutes ?? session.duration) + additionalMinutes,
        // The extra time is billed: previously the time was added but the amount was not.
        // Collected at the counter (staff-only endpoint) until customer self-extend with payment exists.
        baseAmount: session.baseAmount + additionalAmount,
        amount: (session.amount ?? session.baseAmount) + additionalAmount,
        extended: true,
      },
    });

    res.json({
      session: {
        id: extended.id,
        endTime: extended.endTime,
        duration: extended.duration,
        extended: extended.extended,
      },
      additionalAmount,
    });
  } catch (error) {
    next(error);
  }
};

export const endSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const session = await sessionOr404(id);
    const challenge = asChallenge(session.challengeData);

    if (session.isChallengeSession && challenge && !challenge.winner) {
      const updated = await prisma.session.update({ where: { id }, data: { status: 'ended' } });

      const { getIO, toAdmins } = await import('../websocket/server.js');
      const io = getIO();
      if (io) {
        io.of('/customer').to(`session:${id}`).emit('challenge_session_ended', {
          session_id: id,
          message: 'Session ended. Please select the winner.',
        });
        toAdmins(io)?.emit('challenge_session_ended', {
          session_id: id,
          message: 'Challenge session ended. Select the winner.',
        });
      }

      res.json({ id: updated.id, status: updated.status, requiresWinnerSelection: true });
      return;
    }

    const pauseHistory = asPauseHistory(session.pauseHistory);
    let finalTotalPausedDuration = session.totalPausedDuration || 0;
    if (session.currentPauseStart && session.status === 'paused') {
      const pauseEnd = new Date();
      const pauseDuration = Math.round((pauseEnd.getTime() - session.currentPauseStart.getTime()) / (1000 * 60));
      finalTotalPausedDuration += pauseDuration;

      if (pauseHistory.length > 0) {
        const lastPause = pauseHistory[pauseHistory.length - 1];
        lastPause.endTime = pauseEnd;
        lastPause.duration = pauseDuration;
      }
    }

    const actualEndTime = new Date();
    const actualStartTime = session.actualStartTime || session.startTime;
    const totalElapsedMinutes = Math.round((actualEndTime.getTime() - actualStartTime.getTime()) / (1000 * 60));
    const actualUsageMinutes = totalElapsedMinutes - finalTotalPausedDuration;

    let finalAmount = session.amount || 0;

    if (!session.isChallengeSession) {
      const activity = await prisma.activity.findUnique({ where: { id: session.activityId } });
      if (activity && actualUsageMinutes < session.duration) {
        // Ended early: the time actually played, never more than the price agreed when it was booked.
        const unit = await prisma.activityUnit.findUnique({ where: { id: session.unitId } });
        const played = await priceBooking({
          activity, unit, players: session.players, minutes: Math.max(0, actualUsageMinutes), start: actualStartTime,
        });
        finalAmount = Math.min(played.amount, session.amount ?? played.amount);
      }
    }

    const endedSession = await prisma.session.update({
      where: { id },
      data: {
        status: 'ended',
        endTime: actualEndTime,
        actualEndTime,
        finalAmount,
        totalPausedDuration: finalTotalPausedDuration,
        currentPauseStart: null,
        pauseHistory: toJson(pauseHistory),
      },
    });

    await releaseUnitIfIdle(session.unitId);

    // Close the booking too, so its original time window stops blocking new bookings of this
    // station (previously an early-ended session kept the station "booked" until its planned end).
    if (session.reservationId) {
      await prisma.reservation.updateMany({
        where: { id: session.reservationId, status: 'payment_confirmed' },
        data: { status: 'completed' },
      });
    }

    const { redisUtils } = await import('../config/redis.js');
    await redisUtils.delete(`session:${id}`);

    try {
      await processWaitingQueue(session.activityId);
    } catch (error) {
      console.error('Error processing waiting queue:', error);
    }

    const { getIO, notifyCustomerById, toAdmins } = await import('../websocket/server.js');
    const io = getIO();
    if (io) {
      const sessionData = {
        session_id: id,
        status: endedSession.status,
        finalAmount: endedSession.finalAmount,
        totalAmount: session.amount,
        totalPausedDuration: endedSession.totalPausedDuration,
        actualUsageMinutes,
        actualEndTime: endedSession.actualEndTime,
        message: 'Session ended successfully',
      };

      notifyCustomerById(id, 'session', 'session_ended', sessionData);
      toAdmins(io)?.emit('session_ended', sessionData);
    }

    res.json({
      id: endedSession.id,
      status: endedSession.status,
      finalAmount: endedSession.finalAmount,
      totalPausedDuration: endedSession.totalPausedDuration,
      actualUsageMinutes,
      paymentStatus: endedSession.paymentStatus,
    });
  } catch (error) {
    next(error);
  }
};

export const getSessionsByPhone = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const sessions = await prisma.session.findMany({
      where: { customerPhone: req.params.phone },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    res.json(
      sessions.map((s) => ({
        id: s.id,
        activityId: s.activityId,
        activityType: s.activityType,
        unitId: s.unitId,
        customerName: s.customerName,
        customerPhone: s.customerPhone,
        startTime: s.startTime,
        endTime: s.endTime,
        duration: s.duration,
        amount: s.amount,
        paymentStatus: s.paymentStatus,
        status: s.status,
      }))
    );
  } catch (error) {
    next(error);
  }
};

export const createChallengeSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { players, activityId, activityType, duration, qrContext, customerName, customerPhone } = req.body;

    if (!players || players.length < 2) {
      throw new AppError('At least 2 players are required for a challenge', 400);
    }
    if (!activityId || !activityType) {
      throw new AppError('Activity ID and type are required', 400);
    }
    if (!duration || duration < 15 || duration > 480) {
      throw new AppError('Duration must be between 15 minutes and 8 hours', 400);
    }

    const activity = await findActivityByIdOrType(String(activityId));
    if (!activity) {
      throw new AppError('Activity not found', 404);
    }

    const availableUnit = await prisma.activityUnit.findFirst({
      where: { activityId: activity.id, status: 'available' },
      orderBy: { name: 'asc' },
    });
    if (!availableUnit) {
      throw new AppError('No available units for this activity', 400);
    }

    const amountPerPlayer = calculateActivityPrice(activity, duration, isPeakHour());
    const totalAmount = amountPerPlayer * players.length;

    const startTime = new Date();
    const endTime = new Date(startTime.getTime() + duration * 60 * 1000);
    const starterName = customerName || players[0].name;
    const starterPhone = customerPhone || players[0].phone || '0000000000';

    const challengeData: ChallengeData = {
      sessionType: 'challenge',
      players: players.map((p: any) => ({ name: String(p.name).trim(), phone: p.phone, isWinner: false, hasVoted: false })),
      totalPlayers: players.length,
      challengeStartedBy: starterName,
      challengeStartedByPhone: starterPhone,
    };

    const guest = issueGuestToken();
    const session = await withClaimedUnit(availableUnit.id, () => prisma.session.create({
      data: {
        accessTokenHash: guest.hash,
        activityId: activity.id,
        activityType,
        unitId: availableUnit.id,
        customerName: starterName,
        customerPhone: starterPhone,
        startTime,
        endTime,
        actualStartTime: startTime,
        duration,
        baseAmount: totalAmount,
        amount: totalAmount,
        paymentStatus: 'pending',
        qrContext: qrContext || {},
        status: 'active',
        extended: false,
        isChallengeSession: true,
        challengeData: toJson(challengeData),
      },
    }));

    const { getIO, toAdmins } = await import('../websocket/server.js');
    const io = getIO();
    if (io) {
      const payload = {
        session_id: session.id,
        players: players.map((p: any) => p.name),
        activity: activity.name,
        duration,
      };
      io.of('/customer').to(`session:${session.id}`).emit('challenge_session_started', payload);
      toAdmins(io)?.emit('challenge_session_started', payload);
    }

    const { accessTokenHash: _hash, ...sessionFields } = session;
    res.status(201).json({ ...sessionFields, accessToken: guest.token });
  } catch (error) {
    next(error);
  }
};

const loadChallenge = async (id: string, action: string) => {
  const session = await sessionOr404(id);
  const challengeData = asChallenge(session.challengeData);

  if (!session.isChallengeSession || !challengeData) {
    throw new AppError('This is not a challenge session', 400);
  }
  if (session.status !== 'ended' && session.status !== 'completed') {
    throw new AppError(`Session must be ended before ${action}`, 400);
  }
  return { session, challengeData };
};

export const voteWinner = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const { winnerName, voterName } = req.body;

    const { challengeData } = await loadChallenge(id, 'voting');

    const voter = challengeData.players.find((p) => p.name === voterName);
    if (!voter) {
      throw new AppError('Voter not found in players list', 400);
    }

    voter.hasVoted = true;
    voter.voteFor = winnerName;

    const allVoted = challengeData.players.every((p) => p.hasVoted);

    if (allVoted) {
      const voteCounts: Record<string, number> = {};
      challengeData.players.forEach((p) => {
        if (p.voteFor) voteCounts[p.voteFor] = (voteCounts[p.voteFor] || 0) + 1;
      });

      let maxVotes = 0;
      let winner = '';
      Object.entries(voteCounts).forEach(([name, votes]) => {
        if (votes > maxVotes) {
          maxVotes = votes;
          winner = name;
        }
      });

      if (winner) {
        challengeData.winner = winner;
        challengeData.winnerSelectedBy = 'players';
        challengeData.winnerSelectedAt = new Date();
        challengeData.players.forEach((p) => {
          p.isWinner = p.name === winner;
        });
      }
    }

    const updated = await prisma.session.update({ where: { id }, data: { challengeData: toJson(challengeData) } });

    const { getIO, toAdmins } = await import('../websocket/server.js');
    const io = getIO();
    if (io) {
      const payload = { session_id: id, voter: voterName, winner: winnerName, allVoted, selectedWinner: challengeData.winner };
      io.of('/customer').to(`session:${id}`).emit('winner_voted', payload);
      toAdmins(io)?.emit('winner_voted', payload);
    }

    res.json({ id: updated.id, challengeData: updated.challengeData, allVoted, winner: challengeData.winner });
  } catch (error) {
    next(error);
  }
};

export const selectWinner = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const { winnerName, selectedBy = 'admin' } = req.body;

    const { challengeData } = await loadChallenge(id, 'selecting winner');

    if (!challengeData.players.some((p) => p.name === winnerName)) {
      throw new AppError('Winner not found in players list', 400);
    }

    challengeData.winner = winnerName;
    challengeData.winnerSelectedBy = selectedBy;
    challengeData.winnerSelectedAt = new Date();
    challengeData.players.forEach((p) => {
      p.isWinner = p.name === winnerName;
    });

    const updated = await prisma.session.update({ where: { id }, data: { challengeData: toJson(challengeData) } });

    const { getIO, toAdmins } = await import('../websocket/server.js');
    const io = getIO();
    if (io) {
      const payload = { session_id: id, winner: winnerName, selectedBy };
      io.of('/customer').to(`session:${id}`).emit('winner_selected', payload);
      toAdmins(io)?.emit('winner_selected', payload);
    }

    res.json({ id: updated.id, challengeData: updated.challengeData, winner: winnerName });
  } catch (error) {
    next(error);
  }
};

export const pauseSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const { reason, pausedBy = 'customer' } = req.body;

    const session = await sessionOr404(id);

    if (session.status !== 'active') {
      throw new AppError('Session must be active to pause', 400);
    }
    if (session.currentPauseStart) {
      throw new AppError('Session is already paused', 400);
    }

    const pauseStart = new Date();
    const pauseHistory = asPauseHistory(session.pauseHistory);
    pauseHistory.push({ startTime: pauseStart, reason, pausedBy: pausedBy === 'admin' ? 'admin' : 'customer' });

    const updated = await prisma.session.update({
      where: { id },
      data: { currentPauseStart: pauseStart, status: 'paused', pauseHistory: toJson(pauseHistory) },
    });

    const payload = {
      session_id: id,
      status: updated.status,
      currentPauseStart: updated.currentPauseStart,
      pauseHistory: updated.pauseHistory,
      pausedBy,
      reason,
      timestamp: new Date().toISOString(),
    };

    const { getIO, notifyCustomerById, toAdmins } = await import('../websocket/server.js');
    notifyCustomerById(id, 'session', 'session_paused', payload);
    toAdmins(getIO())?.emit('session_paused', payload);

    res.json({
      id: updated.id,
      status: updated.status,
      currentPauseStart: updated.currentPauseStart,
      pauseHistory: updated.pauseHistory,
    });
  } catch (error) {
    next(error);
  }
};

export const resumeSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const { resumedBy = 'customer' } = req.body;

    const session = await sessionOr404(id);

    if (session.status !== 'paused') {
      throw new AppError('Session is not paused', 400);
    }
    if (!session.currentPauseStart) {
      throw new AppError('No active pause found', 400);
    }

    const pauseEnd = new Date();
    const pauseDuration = Math.round((pauseEnd.getTime() - session.currentPauseStart.getTime()) / (1000 * 60));

    const pauseHistory = asPauseHistory(session.pauseHistory);
    const lastPause = pauseHistory[pauseHistory.length - 1];
    if (lastPause) {
      lastPause.endTime = pauseEnd;
      lastPause.duration = pauseDuration;
      if (!lastPause.pausedBy) {
        lastPause.pausedBy = resumedBy === 'admin' ? 'admin' : 'customer';
      }
    }

    const updated = await prisma.session.update({
      where: { id },
      data: {
        status: 'active',
        currentPauseStart: null,
        totalPausedDuration: (session.totalPausedDuration || 0) + pauseDuration,
        endTime: new Date(session.endTime.getTime() + pauseDuration * 60 * 1000),
        pauseHistory: toJson(pauseHistory),
      },
    });

    const payload = {
      session_id: id,
      status: updated.status,
      endTime: updated.endTime,
      totalPausedDuration: updated.totalPausedDuration,
      pauseHistory: updated.pauseHistory,
      resumedBy,
      pauseDuration,
      timestamp: new Date().toISOString(),
    };

    const { getIO, notifyCustomerById, toAdmins } = await import('../websocket/server.js');
    notifyCustomerById(id, 'session', 'session_resumed', payload);

    const io = getIO();
    if (io) {
      toAdmins(io)?.emit('session_resumed', payload);

      const remaining = Math.max(0, Math.floor((updated.endTime.getTime() - Date.now()) / 1000));
      const elapsed =
        Math.floor((Date.now() - updated.startTime.getTime()) / 1000) - updated.totalPausedDuration * 60;
      io.of('/customer').to(`session:${id}`).emit('timer_update', {
        session_id: id,
        elapsed_seconds: elapsed,
        remaining_seconds: remaining,
        new_end_time: updated.endTime.toISOString(),
        timestamp: Date.now(),
      });
    }

    res.json({
      id: updated.id,
      status: updated.status,
      endTime: updated.endTime,
      totalPausedDuration: updated.totalPausedDuration,
      pauseHistory: updated.pauseHistory,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    await sessionOr404(id);

    await prisma.session.delete({ where: { id } });

    const { redisUtils } = await import('../config/redis.js');
    await redisUtils.delete(`session:${id}`);

    const { getIO, toAdmins } = await import('../websocket/server.js');
    toAdmins(getIO())?.emit('session_deleted', { session_id: id, timestamp: new Date().toISOString() });

    res.json({ success: true, message: 'Session deleted successfully', id });
  } catch (error) {
    next(error);
  }
};


/**
 * POST /api/sessions/:id/settle { method: 'cash' | 'upi' | 'card' } — staff record that the counter was paid.
 * Revenue counts it from here. A session paid online can't be re-marked.
 */
export const settleSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const method = String(req.body?.method ?? '');
    if (!['cash', 'upi', 'card'].includes(method)) throw new AppError('Choose cash, UPI or card.', 400);
    const session = await sessionOr404(req.params.id);
    if (session.paymentStatus === 'paid') throw new AppError('This session was already paid online.', 400);
    const updated = await prisma.session.update({
      where: { id: session.id },
      data: { paymentStatus: 'offline', paymentId: method },
    });
    const { getIO, toAdmins } = await import('../websocket/server.js');
    toAdmins(getIO())?.emit('payment_completed', {
      type: 'session',
      sessionId: session.id,
      amount: updated.finalAmount ?? updated.amount ?? updated.baseAmount,
      paymentMethod: method,
      timestamp: new Date().toISOString(),
    });
    res.json({ id: updated.id, paymentStatus: updated.paymentStatus, method, amount: updated.finalAmount ?? updated.amount ?? updated.baseAmount });
  } catch (error) {
    next(error);
  }
};
