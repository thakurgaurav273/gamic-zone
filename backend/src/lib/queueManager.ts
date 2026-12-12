import { prisma } from '../config/database.js';

/**
 * Find an available unit for an activity
 */
export const findAvailableUnit = async (activityId: string) => {
  return prisma.activityUnit.findFirst({
    where: { activityId, status: 'available' },
    orderBy: { name: 'asc' },
  });
};

/**
 * Add reservation to waiting queue
 */
export const addToWaitingQueue = async (
  reservationId: string,
  activityId: string,
  customerName: string,
  customerPhone: string,
  durationMinutes: number,
  amount: number,
  paymentId: string,
  paymentStatus: 'paid' | 'offline',
  qrContext?: any
) => {
  const lastQueueEntry = await prisma.waitingQueue.findFirst({
    where: { activityId, status: 'waiting' },
    orderBy: { position: 'desc' },
  });

  const nextPosition = lastQueueEntry ? lastQueueEntry.position + 1 : 1;

  const queueEntry = await prisma.waitingQueue.create({
    data: {
      reservationId,
      activityId,
      customerName,
      customerPhone,
      durationMinutes,
      amount,
      paymentId,
      paymentStatus,
      position: nextPosition,
      status: 'waiting',
      qrContext: qrContext || {},
    },
  });

  const { getIO, toAdmins, notifyCustomerByPhone } = await import('../websocket/server.js');
  const io = getIO();
  if (io) {
    toAdmins(io)?.emit('queue_updated', { action: 'added', queueEntry });
    notifyCustomerByPhone(customerPhone, 'queue_status', {
      reservationId,
      position: nextPosition,
      status: 'waiting',
      message: `You're #${nextPosition} in line`,
    });
  }

  return queueEntry;
};

/**
 * Process waiting queue - notify next customer when a unit becomes available
 */
export const processWaitingQueue = async (activityId: string): Promise<void> => {
  const nextInQueue = await prisma.waitingQueue.findFirst({
    where: { activityId, status: 'waiting' },
    orderBy: { position: 'asc' },
    include: { activity: { select: { name: true } } },
  });

  if (!nextInQueue) return;

  const availableUnit = await findAvailableUnit(activityId);
  if (!availableUnit) return;

  const { getIO, notifyCustomerByPhone, toAdmins } = await import('../websocket/server.js');
  if (getIO()) {
    notifyCustomerByPhone(nextInQueue.customerPhone, 'queue_resource_available', {
      reservationId: nextInQueue.reservationId,
      activityId,
      activityName: nextInQueue.activity?.name || 'Activity',
      unitId: availableUnit.id,
      unitName: availableUnit.name,
      amount: nextInQueue.amount,
      duration: nextInQueue.durationMinutes,
      message: `${availableUnit.name} is free. Head to the counter: you're next.`,
      timestamp: new Date().toISOString(),
    });
  }
};

export const reorderQueuePositions = async (activityId: string): Promise<void> => {
  const waitingEntries = await prisma.waitingQueue.findMany({
    where: { activityId, status: 'waiting' },
    orderBy: { position: 'asc' },
  });

  await prisma.$transaction(
    waitingEntries.map((entry, i) =>
      prisma.waitingQueue.update({ where: { id: entry.id }, data: { position: i + 1 } })
    )
  );

  const { getIO, notifyCustomerByPhone } = await import('../websocket/server.js');
  if (!getIO()) return;
  waitingEntries.forEach((entry, i) => {
    notifyCustomerByPhone(entry.customerPhone, 'queue_status', {
      reservationId: entry.reservationId,
      position: i + 1,
      status: 'waiting',
      message: `You're now #${i + 1} in line`,
    });
  });
  const { toAdmins } = await import('../websocket/server.js');
  toAdmins(getIO())?.emit('queue_updated', { action: 'reordered' });
};

/**
 * Get queue status for a customer
 */
export const getQueueStatus = async (reservationId: string) => {
  const queueEntry = await prisma.waitingQueue.findFirst({
    where: { reservationId, status: 'waiting' },
  });

  if (!queueEntry) return null;

  const aheadCount = await prisma.waitingQueue.count({
    where: { activityId: queueEntry.activityId, status: 'waiting', position: { lt: queueEntry.position } },
  });

  return {
    position: queueEntry.position,
    aheadCount,
    status: queueEntry.status,
    estimatedWaitTime: aheadCount * 30,
  };
};
