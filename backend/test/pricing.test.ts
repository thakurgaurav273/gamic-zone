import { describe, expect, it } from 'vitest';
import { calculateActivityPrice, isPeakHour, localHourAndDay } from '../src/lib/pricing.js';

describe('isPeakHour (venue time zone, not server time)', () => {
  // 2026-12-11 is a Friday.
  it('Friday 19:00 IST is peak even when the server runs in UTC', () => {
    expect(isPeakHour(new Date('2026-12-11T13:30:00Z'), 'Asia/Kolkata')).toBe(true); // 19:00 IST
  });

  it('Friday 19:00 UTC (00:30 Saturday IST) is not peak', () => {
    expect(isPeakHour(new Date('2026-12-11T19:00:00Z'), 'Asia/Kolkata')).toBe(false);
  });

  it('weekday evening is not peak', () => {
    expect(isPeakHour(new Date('2026-12-09T13:30:00Z'), 'Asia/Kolkata')).toBe(false); // Wednesday 19:00 IST
  });

  it('peak ends at 22:00', () => {
    expect(isPeakHour(new Date('2026-12-12T16:29:00Z'), 'Asia/Kolkata')).toBe(true); // Sat 21:59 IST
    expect(isPeakHour(new Date('2026-12-12T16:30:00Z'), 'Asia/Kolkata')).toBe(false); // Sat 22:00 IST
  });

  it('reads hour and weekday in the given zone', () => {
    expect(localHourAndDay(new Date('2026-12-11T18:45:00Z'), 'Asia/Kolkata')).toEqual({ hour: 0, day: 6 });
  });
});

describe('calculateActivityPrice', () => {
  const base = { duration: null, peakMultiplier: null };

  it('per-hour pricing is pro-rata', () => {
    expect(calculateActivityPrice({ ...base, pricingType: 'per-hour', baseRate: 150 }, 90)).toBe(225);
  });

  it('per-minute pricing', () => {
    expect(calculateActivityPrice({ ...base, pricingType: 'per-minute', baseRate: 3 }, 45)).toBe(135);
  });

  it('fixed-duration rounds up to whole blocks', () => {
    expect(calculateActivityPrice({ ...base, pricingType: 'fixed-duration', baseRate: 100, duration: 15 }, 20)).toBe(200);
  });

  it('applies the peak multiplier only at peak', () => {
    const act = { ...base, pricingType: 'per-hour', baseRate: 200, peakMultiplier: 1.25 };
    expect(calculateActivityPrice(act, 60, true)).toBe(250);
    expect(calculateActivityPrice(act, 60, false)).toBe(200);
  });
});
