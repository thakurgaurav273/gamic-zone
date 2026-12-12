import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.mock('../src/config/redis.js', () => ({
  redisUtils: {
    acquireLock: async (key: string) => (store.has(key) ? false : (store.set(key, '1'), true)),
    setCache: async (key: string, value: unknown) => void store.set(key, JSON.stringify(value)),
    getCache: async (key: string) => (store.has(key) ? JSON.parse(store.get(key)!) : null),
    delete: async (key: string) => void store.delete(key),
  },
}));

import { requestEmailCode, verifyEmailCode, requestOtp } from '../src/lib/otp.js';
import { setEmailFetch } from '../src/lib/email.js';
import { signCustomerToken, resolveCustomer } from '../src/middleware/customerAuth.js';
import { bookingCustomer } from '../src/lib/bookingCustomer.js';
import { runWithContext } from '../src/lib/requestContext.js';

const sent: any[] = [];

describe('email sign-in codes', () => {
  beforeEach(() => {
    store.clear();
    sent.length = 0;
    process.env.NODE_ENV = 'test';
    process.env.RESEND_API_KEY = 're_test';
    setEmailFetch((async (_url: string, init: any) => {
      sent.push(JSON.parse(init.body));
      return new Response('{"id":"em"}', { status: 200 });
    }) as any);
  });

  const codeFrom = () => /(\d{6}) is your/.exec(sent.at(-1).subject)![1];

  it('emails a random code that works once', async () => {
    await requestEmailCode('t1', 'p@x.in', 'A3 House');
    expect(sent[0].to).toEqual(['p@x.in']);
    const code = codeFrom();
    expect(code).not.toBe('123456');
    await expect(verifyEmailCode('t1', 'p@x.in', code)).resolves.toBeUndefined();
    await expect(verifyEmailCode('t1', 'p@x.in', code)).rejects.toThrow(/expired/);
  });

  it("doesn't mix up venues, addresses or a phone code", async () => {
    await requestEmailCode('t1', 'p@x.in', 'A3');
    const code = codeFrom();
    await expect(verifyEmailCode('t2', 'p@x.in', code)).rejects.toThrow(/expired/);
    await expect(verifyEmailCode('t1', 'q@x.in', code)).rejects.toThrow(/expired/);
    await requestOtp('t1', '9876543210'); // dev phone code 123456 has its own slot
    await expect(verifyEmailCode('t1', 'p@x.in', '123456')).rejects.toThrow();
  });

  it('lets you ask again at once when the email could not be sent', async () => {
    setEmailFetch((async () => new Response('nope', { status: 500 })) as any);
    await expect(requestEmailCode('t1', 'p@x.in', 'A3')).rejects.toMatchObject({ statusCode: 502 });
    setEmailFetch((async (_u: string, init: any) => (sent.push(JSON.parse(init.body)), new Response('{}'))) as any);
    await expect(requestEmailCode('t1', 'p@x.in', 'A3')).resolves.toBeTruthy();
  });

  it('is off in production without Resend', async () => {
    delete process.env.RESEND_API_KEY;
    process.env.NODE_ENV = 'production';
    await expect(requestEmailCode('t1', 'p@x.in', 'A3')).rejects.toThrow(/not set up/);
  });
});

describe('customer tokens', () => {
  beforeEach(() => {
    process.env.JWT_SECRET = 'x'.repeat(40);
  });
  const req = (token: string) => ({ headers: { 'x-customer-token': token } }) as any;
  const asVenue = <T,>(tenantId: string, fn: () => T) => runWithContext({ tenantId, branchId: null, source: 'domain' }, fn);

  it('carry an email-only customer', async () => {
    const t = signCustomerToken({ customerId: 'c1', tenantId: 't1', phone: null, email: 'p@x.in' });
    expect(await asVenue('t1', () => resolveCustomer(req(t)))).toEqual({ customerId: 'c1', tenantId: 't1', phone: null, email: 'p@x.in' });
  });

  it('still accept phone tokens', async () => {
    const t = signCustomerToken({ customerId: 'c1', tenantId: 't1', phone: '9876543210', email: null });
    expect((await asVenue('t1', () => resolveCustomer(req(t))))?.phone).toBe('9876543210');
  });

  it("don't work at another venue", async () => {
    const t = signCustomerToken({ customerId: 'c1', tenantId: 't1', phone: null, email: 'p@x.in' });
    expect(await asVenue('t2', () => resolveCustomer(req(t)))).toBeNull();
  });
});

describe('bookings made while signed in', () => {
  it('belong to the customer and email the confirmation to them', () => {
    const c = { customerId: 'c1', tenantId: 't1', phone: null, email: 'p@x.in' };
    expect(bookingCustomer(c, undefined)).toEqual({ customerId: 'c1', customerEmail: 'p@x.in' });
    expect(bookingCustomer(c, ' Other@X.in ')).toEqual({ customerId: 'c1', customerEmail: 'other@x.in' });
    expect(bookingCustomer(null, 'nope')).toEqual({ customerId: null, customerEmail: null });
  });
});
