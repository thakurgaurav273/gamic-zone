import { describe, expect, it, vi } from 'vitest';

const rows: Record<string, { tenantId: string; branchId: string | null }> = {
  '11111111-1111-4111-8111-111111111111': { tenantId: 'venue-test', branchId: 'b-test' },
};
vi.mock('../src/config/database.js', () => {
  const find = async ({ where }: any) => rows[where.id] ?? null;
  return { basePrisma: { session: { findUnique: find }, reservation: { findUnique: find }, foodOrder: { findUnique: find } } };
});

import { followBookingVenue } from '../src/middleware/bookingVenue.js';
import { currentContext, runWithContext } from '../src/lib/requestContext.js';

const ID = '11111111-1111-4111-8111-111111111111';
const run = (source: 'default' | 'membership' | 'domain', id = ID) =>
  new Promise<string | undefined>((resolve) =>
    runWithContext({ tenantId: 'venue-a3', branchId: null, source }, () =>
      followBookingVenue('session')({ path: '/x' } as any, {} as any, () => resolve(currentContext()?.tenantId), id)
    )
  );

describe('opening a booking from another venue’s page', () => {
  it("runs a player's request as the booking's venue", async () => {
    expect(await run('default')).toBe('venue-test');
    expect(await run('domain')).toBe('venue-test');
  });

  it('keeps staff inside their own venue', async () => {
    expect(await run('membership')).toBe('venue-a3');
  });

  it('leaves unknown ids alone (they stay "not found")', async () => {
    expect(await run('default', '22222222-2222-4222-8222-222222222222')).toBe('venue-a3');
    expect(await run('default', 'not-a-uuid')).toBe('venue-a3');
  });
});
