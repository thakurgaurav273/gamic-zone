import { describe, expect, it, vi } from 'vitest';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET ||= 'test-secret-for-booking-venue-0000000000';

import { hashGuestToken, issueGuestToken } from '../src/lib/guestAccess.js';

const guest = issueGuestToken();
const rows: Record<string, { tenantId: string; branchId: string | null; accessTokenHash: string | null }> = {
  '11111111-1111-4111-8111-111111111111': { tenantId: 'venue-test', branchId: 'b-test', accessTokenHash: guest.hash },
};
vi.mock('../src/config/database.js', () => {
  const find = async ({ where }: any) => rows[where.id] ?? null;
  return { basePrisma: { session: { findUnique: find }, reservation: { findUnique: find }, foodOrder: { findUnique: find } } };
});

import { followBookingVenue } from '../src/middleware/bookingVenue.js';
import { currentContext, runWithContext } from '../src/lib/requestContext.js';
import { signCustomerToken } from '../src/middleware/customerAuth.js';

const ID = '11111111-1111-4111-8111-111111111111';
const run = (source: 'default' | 'membership' | 'domain', headers: Record<string, string> = {}, id = ID) =>
  new Promise<string | undefined>((resolve) =>
    runWithContext({ tenantId: 'venue-a3', branchId: null, source }, () =>
      followBookingVenue('session')({ path: '/x', headers } as any, {} as any, () => resolve(currentContext()?.tenantId), id)
    )
  );
const withToken = { 'x-guest-tokens': guest.token };
const customer = (tenantId: string) =>
  ({ 'x-customer-token': signCustomerToken({ customerId: 'c-1', tenantId, phone: null, email: 'p@example.com' }) });

describe('opening a booking from another venue’s page', () => {
  it("runs the booking's own player as the booking's venue (booking token)", async () => {
    expect(hashGuestToken(guest.token)).toBe(guest.hash);
    expect(await run('default', withToken)).toBe('venue-test');
    expect(await run('domain', withToken)).toBe('venue-test');
  });

  it("runs a player signed in at the booking's venue as that venue", async () => {
    expect(await run('domain', customer('venue-test'))).toBe('venue-test');
  });

  it('keeps everyone else in their own venue, so the booking stays "not found"', async () => {
    expect(await run('domain')).toBe('venue-a3'); // an id alone is not enough
    expect(await run('domain', { 'x-guest-tokens': issueGuestToken().token })).toBe('venue-a3'); // someone else's token
    expect(await run('domain', customer('venue-a3'))).toBe('venue-a3'); // signed in at another venue
    const forged = jwt.sign({ typ: 'customer', tid: 'venue-test', email: 'p@example.com' }, 'wrong-secret', { subject: 'c-1' });
    expect(await run('domain', { 'x-customer-token': forged })).toBe('venue-a3');
  });

  it('keeps staff inside their own venue', async () => {
    expect(await run('membership', withToken)).toBe('venue-a3');
  });

  it('leaves unknown ids alone (they stay "not found")', async () => {
    expect(await run('default', withToken, '22222222-2222-4222-8222-222222222222')).toBe('venue-a3');
    expect(await run('default', withToken, 'not-a-uuid')).toBe('venue-a3');
  });
});
