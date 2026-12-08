import { prisma } from '../config/database.js';

/**
 * Atomically marks a unit occupied only if it is currently available.
 * Returns false when another booking/approval took it first (check-and-set in one UPDATE),
 * which closes the race where two flows both saw "available" and both started a session.
 */
export const claimUnit = async (unitId: string): Promise<boolean> => {
  const result = await prisma.activityUnit.updateMany({
    where: { id: unitId, status: 'available' },
    data: { status: 'occupied' },
  });
  return result.count === 1;
};

/** Gives a claimed unit back (used when the step after claiming fails). */
export const releaseUnit = async (unitId: string): Promise<void> => {
  await prisma.activityUnit.updateMany({
    where: { id: unitId, status: 'occupied' },
    data: { status: 'available' },
  });
};

/**
 * Claims the unit, runs `fn` (typically the session insert), and gives the unit back if
 * `fn` fails. Throws 409 if the unit was taken in the meantime.
 */
export const withClaimedUnit = async <T>(unitId: string, fn: () => Promise<T>): Promise<T> => {
  if (!(await claimUnit(unitId))) {
    const { AppError } = await import('../middleware/errorHandler.js');
    throw new AppError('This station was just taken. Please pick another one.', 409);
  }
  try {
    return await fn();
  } catch (error: any) {
    await releaseUnit(unitId);
    // Database guard "sessions_one_active_per_unit" (one running session per station).
    if (error?.code === 'P2002') {
      const { AppError } = await import('../middleware/errorHandler.js');
      throw new AppError('This station already has a running session.', 409);
    }
    throw error;
  }
};
