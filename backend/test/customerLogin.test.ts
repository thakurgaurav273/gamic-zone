import { beforeEach, describe, expect, it, vi } from 'vitest';

// In-memory stand-in for the Redis helpers the OTP code uses.
const store = new Map<string, string>();
vi.mock('../src/config/redis.js', () => ({
  redisUtils: {
    acquireLock: async (key: string) => (store.has(key) ? false : (store.set(key, '1'), true)),
    setCache: async (key: string, value: unknown) => void store.set(key, JSON.stringify(value)),
    getCache: async (key: string) => (store.has(key) ? JSON.parse(store.get(key)!) : null),
    delete: async (key: string) => void store.delete(key),
  },
}));

import { normalizePhone } from '../src/lib/phone.js';
import { isAtVenue, checkInWindowMinutes } from '../src/lib/sessionStart.js';
import { requestOtp, verifyOtp, otpProvider } from '../src/lib/otp.js';

describe('phone numbers', () => {
  it('keeps 10-digit Indian mobiles in the shape bookings use', () => {
    expect(normalizePhone('98765 43210')).toBe('9876543210');
    expect(normalizePhone('+91 98765-43210')).toBe('9876543210');
    expect(normalizePhone('09876543210')).toBe('9876543210');
  });
  it('rejects landlines, short numbers and junk', () => {
    expect(normalizePhone('1234567890')).toBeNull();
    expect(normalizePhone('98765')).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
  });
});

describe('check-in hold', () => {
  it('treats a booking with a venue QR as at the venue', () => {
    expect(isAtVenue({ tableId: '7' })).toBe(true);
    expect(isAtVenue({ branchId: 'b' })).toBe(true);
    expect(isAtVenue({})).toBe(false);
    expect(isAtVenue(null)).toBe(false);
  });
  it('defaults to a 30 minute window and ignores silly values', () => {
    delete process.env.CHECKIN_WINDOW_MINUTES;
    expect(checkInWindowMinutes()).toBe(30);
    process.env.CHECKIN_WINDOW_MINUTES = '45';
    expect(checkInWindowMinutes()).toBe(45);
    process.env.CHECKIN_WINDOW_MINUTES = '2';
    expect(checkInWindowMinutes()).toBe(30);
    delete process.env.CHECKIN_WINDOW_MINUTES;
  });
});

describe('sign-in codes', () => {
  beforeEach(() => {
    store.clear();
    delete process.env.OTP_PROVIDER;
    delete process.env.OTP_DEV_CODE;
    process.env.NODE_ENV = 'test';
  });

  it('uses the fixed dev code outside production', async () => {
    const res = await requestOtp('t1', '9876543210');
    expect(res.devMode).toBe(true);
    await expect(verifyOtp('t1', '9876543210', '123456')).resolves.toBeUndefined();
  });

  it('accepts a code only once', async () => {
    await requestOtp('t1', '9876543210');
    await verifyOtp('t1', '9876543210', '123456');
    await expect(verifyOtp('t1', '9876543210', '123456')).rejects.toThrow(/expired/);
  });

  it('counts wrong codes and locks after five', async () => {
    await requestOtp('t1', '9876543210');
    for (let i = 0; i < 5; i++) {
      await expect(verifyOtp('t1', '9876543210', '000000')).rejects.toThrow();
    }
    await expect(verifyOtp('t1', '9876543210', '123456')).rejects.toThrow(/Too many/);
  });

  it('does not share codes across venues or phones', async () => {
    await requestOtp('t1', '9876543210');
    await expect(verifyOtp('t2', '9876543210', '123456')).rejects.toThrow(/expired/);
    await expect(verifyOtp('t1', '9123456780', '123456')).rejects.toThrow(/expired/);
  });

  it('makes you wait before resending', async () => {
    await requestOtp('t1', '9876543210');
    await expect(requestOtp('t1', '9876543210')).rejects.toThrow(/wait/);
  });

  it('is off in production until a provider is chosen', async () => {
    process.env.NODE_ENV = 'production';
    expect(otpProvider()).toBeNull();
    await expect(requestOtp('t1', '9876543210')).rejects.toThrow(/not set up/);
    process.env.OTP_PROVIDER = 'dev';
    expect(otpProvider()?.name).toBe('dev');
  });
});
