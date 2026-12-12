import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = {
  sessions: [] as { unitId: string; status: string }[],
  units: [] as { id: string; status: string }[],
  queue: [] as { activityId: string; status: string; position: number; reservationId: string; customerName: string; createdAt: Date }[],
};

vi.mock('../src/config/redis.js', () => ({ redisUtils: { set: vi.fn(), delete: vi.fn() } }));
vi.mock('../src/lib/units.js', () => ({ withClaimedUnit: vi.fn() }));
vi.mock('../src/config/database.js', () => ({
  prisma: {
    session: {
      count: async ({ where }: any) => db.sessions.filter((s) => s.unitId === where.unitId && where.status.in.includes(s.status)).length,
    },
    activityUnit: {
      updateMany: async ({ where, data }: any) => {
        const hits = db.units.filter((u) => u.id === where.id && u.status === where.status);
        hits.forEach((u) => (u.status = data.status));
        return { count: hits.length };
      },
    },
    waitingQueue: {
      findFirst: async ({ where }: any) =>
        db.queue
          .filter((q) => q.activityId === where.activityId && q.status === where.status)
          .sort((a, b) => a.position - b.position)[0] ?? null,
    },
  },
}));

import { assertNobodyWaiting, paidOnline, releaseUnitIfIdle } from '../src/lib/stations.js';

beforeEach(() => {
  db.sessions = [];
  db.units = [{ id: 'ps5-1', status: 'occupied' }];
  db.queue = [];
});

describe('freeing a station', () => {
  it('frees it when nobody is on it', async () => {
    expect(await releaseUnitIfIdle('ps5-1')).toBe(true);
    expect(db.units[0].status).toBe('available');
  });

  it('never frees a station someone is playing on (or is about to start on)', async () => {
    for (const status of ['active', 'paused', 'scheduled']) {
      db.units[0].status = 'occupied';
      db.sessions = [{ unitId: 'ps5-1', status }];
      expect(await releaseUnitIfIdle('ps5-1')).toBe(false);
      expect(db.units[0].status).toBe('occupied');
    }
  });

  it('leaves maintenance alone', async () => {
    db.units[0].status = 'maintenance';
    expect(await releaseUnitIfIdle('ps5-1')).toBe(false);
    expect(db.units[0].status).toBe('maintenance');
  });
});

describe('queue fairness', () => {
  it('lets a walk-in start when nobody is waiting', async () => {
    await expect(assertNobodyWaiting('ps5')).resolves.toBeUndefined();
  });

  it('blocks a walk-in and names the first person in line', async () => {
    db.queue = [
      { activityId: 'ps5', status: 'waiting', position: 2, reservationId: 'r2', customerName: 'Aisha', createdAt: new Date() },
      { activityId: 'ps5', status: 'waiting', position: 1, reservationId: 'r1', customerName: 'Rahul', createdAt: new Date(Date.now() - 12 * 60_000) },
      { activityId: 'racing', status: 'waiting', position: 1, reservationId: 'r3', customerName: 'Kabir', createdAt: new Date() },
    ];
    const err: any = await assertNobodyWaiting('ps5').catch((e) => e);
    expect(err.statusCode).toBe(409);
    expect(err.code).toBe('queue_waiting');
    expect(err.details.waiting).toMatchObject({ reservationId: 'r1', name: 'Rahul', position: 1, minutes: 12 });
  });

  it('ignores people already given a station or who left', async () => {
    db.queue = [{ activityId: 'ps5', status: 'assigned', position: 1, reservationId: 'r1', customerName: 'Rahul', createdAt: new Date() }];
    await expect(assertNobodyWaiting('ps5')).resolves.toBeUndefined();
  });
});

describe('who paid online', () => {
  it('only counts a real gateway payment', () => {
    expect(paidOnline({ paymentId: 'pay_Nx81' } as any)).toBe(true);
    for (const paymentId of ['offline', 'queue', 'admin_assigned', null]) expect(paidOnline({ paymentId } as any)).toBe(false);
  });
});
