import { describe, expect, it } from 'vitest';
import { calculateActivityPrice } from '../src/lib/pricing.js';
import {
  RateError, checkPlayers, cleanDurationDiscounts, cleanHappyHours, cleanPlayerRates, cleanUnitPricing,
  happyHourAt, playerOptions, quote, type HappyHour,
} from '../src/lib/rates.js';

const TZ = 'Asia/Kolkata';
// Wed 16 Dec 2026, 14:00 IST
const WED_2PM = new Date('2026-12-16T08:30:00Z');
const ps5 = {
  id: 'ps5', name: 'PS5', pricingType: 'per-hour', baseRate: 200, duration: null, peakMultiplier: 1.2,
  playerRates: [{ players: 3, rate: 450 }, { players: 4, rate: 500 }],
  durationDiscounts: [{ minMinutes: 180, percent: 10 }, { minMinutes: 240, percent: 15 }],
};
const sum = (q: ReturnType<typeof quote>) => q.lines.reduce((s, l) => s + l.amount, 0);

describe('rate card quote', () => {
  it('without any rules, prices exactly as before', () => {
    const plain = [
      { id: 'a', pricingType: 'per-hour', baseRate: 150, duration: null, peakMultiplier: 1.5 },
      { id: 'b', pricingType: 'per-minute', baseRate: 3.5, duration: null, peakMultiplier: null },
      { id: 'c', pricingType: 'fixed-duration', baseRate: 100, duration: 15, peakMultiplier: 1.25 },
    ];
    for (const a of plain) {
      for (const m of [15, 30, 45, 90, 125]) {
        for (const peak of [false, true]) {
          const q = quote({ activity: a, minutes: m, start: WED_2PM, peak, timeZone: TZ });
          expect(q.amount).toBe(calculateActivityPrice(a, m, peak));
          expect(sum(q)).toBe(q.amount);
        }
      }
    }
  });

  it('charges the rate for the number of players (1 player = base rate)', () => {
    expect(quote({ activity: ps5, players: 1, minutes: 60, start: WED_2PM, peak: false, timeZone: TZ }).amount).toBe(200);
    expect(quote({ activity: ps5, players: 3, minutes: 60, start: WED_2PM, peak: false, timeZone: TZ }).amount).toBe(450);
    const q = quote({ activity: ps5, players: 4, minutes: 90, start: WED_2PM, peak: false, timeZone: TZ });
    expect(q.amount).toBe(750);
    expect(q.lines[0].label).toBe('PS5, 4 players, 1 hr 30 min');
  });

  it("adds the station's extra per hour, then the peak multiplier", () => {
    const q = quote({
      activity: ps5, unit: { name: 'Room 1', label: 'Private room', extraPerHour: 300 }, players: 4,
      minutes: 60, start: WED_2PM, peak: true, timeZone: TZ,
    });
    expect(q.amount).toBe(Math.round((500 + 300) * 1.2));
    expect(q.lines.map((l) => l.label)).toEqual(['PS5, 4 players, 1 hr', 'Private room (+₹300/hr)', 'Peak hours (×1.2)']);
    expect(sum(q)).toBe(q.amount);
  });

  it('gives the longest-session discount reached', () => {
    expect(quote({ activity: ps5, minutes: 120, start: WED_2PM, peak: false, timeZone: TZ }).offer).toBeNull();
    const q = quote({ activity: ps5, minutes: 180, start: WED_2PM, peak: false, timeZone: TZ });
    expect(q.offer).toEqual({ kind: 'long_session', label: '3 hr+ discount', percent: 10 });
    expect(q.amount).toBe(540);
    expect(quote({ activity: ps5, minutes: 300, start: WED_2PM, peak: false, timeZone: TZ }).offer?.percent).toBe(15);
  });

  const weekdayAfternoons: HappyHour = {
    label: 'Weekday afternoons', days: [0, 1, 2, 3, 4], start: '12:00', end: '16:00', percent: 30, activityIds: [],
  };

  it('applies a happy hour by the venue’s clock and day', () => {
    expect(happyHourAt([weekdayAfternoons], 'ps5', WED_2PM, TZ)?.percent).toBe(30);
    expect(happyHourAt([weekdayAfternoons], 'ps5', new Date('2026-12-16T11:00:00Z'), TZ)).toBeNull(); // 16:30 IST
    expect(happyHourAt([weekdayAfternoons], 'ps5', new Date('2026-12-19T08:30:00Z'), TZ)).toBeNull(); // Saturday
    expect(happyHourAt([{ ...weekdayAfternoons, activityIds: ['snooker'] }], 'ps5', WED_2PM, TZ)).toBeNull();
    // the same instant is 03:30 in New York: outside the window there
    expect(happyHourAt([weekdayAfternoons], 'ps5', WED_2PM, 'America/New_York')).toBeNull();
  });

  it('never stacks offers: the bigger one wins', () => {
    const q = quote({ activity: ps5, minutes: 240, start: WED_2PM, peak: false, happyHours: [weekdayAfternoons], timeZone: TZ });
    expect(q.offer).toEqual({ kind: 'happy_hour', label: 'Weekday afternoons', percent: 30 });
    expect(q.amount).toBe(560);
    const small = { ...weekdayAfternoons, percent: 5 };
    expect(quote({ activity: ps5, minutes: 240, start: WED_2PM, peak: false, happyHours: [small], timeZone: TZ }).offer?.kind).toBe('long_session');
  });

  it('lines always add up to the amount', () => {
    for (const m of [17, 31, 47, 61, 199, 241]) {
      const q = quote({
        activity: { ...ps5, baseRate: 133 }, unit: { extraPerHour: 77 }, players: 3, minutes: m,
        start: WED_2PM, peak: true, happyHours: [weekdayAfternoons], timeZone: TZ,
      });
      expect(sum(q)).toBe(q.amount);
    }
  });
});

describe('player counts', () => {
  it('offers 1 plus the listed counts', () => {
    expect(playerOptions(ps5).map((o) => o.players)).toEqual([1, 3, 4]);
    expect(playerOptions({ ...ps5, playerRates: [] })).toEqual([]);
  });

  it('refuses counts the venue doesn’t offer', () => {
    expect(checkPlayers(ps5, 4)).toBe(4);
    expect(checkPlayers(ps5, undefined)).toBe(1);
    expect(() => checkPlayers(ps5, 2)).toThrow(/1, 3, 4/);
    expect(() => checkPlayers(ps5, 0)).toThrow(RateError);
    expect(checkPlayers({ ...ps5, playerRates: [] }, 3)).toBe(1); // no player pricing: count doesn't matter
  });
});

describe('cleaning rate settings', () => {
  it('player prices: sorted, blanks dropped, duplicates refused', () => {
    expect(cleanPlayerRates([{ players: '4', rate: '500' }, { players: '', rate: '' }, { players: 2, rate: 300 }])).toEqual([
      { players: 2, rate: 300 }, { players: 4, rate: 500 },
    ]);
    expect(() => cleanPlayerRates([{ players: 2, rate: 1 }, { players: 2, rate: 2 }])).toThrow(/twice/);
    expect(() => cleanPlayerRates([{ players: 11, rate: 1 }])).toThrow(RateError);
  });

  it('longer-session discounts', () => {
    expect(cleanDurationDiscounts([{ minMinutes: 240, percent: 15 }, { minMinutes: 180, percent: 10 }])).toEqual([
      { minMinutes: 180, percent: 10 }, { minMinutes: 240, percent: 15 },
    ]);
    expect(() => cleanDurationDiscounts([{ minMinutes: 60, percent: 95 }])).toThrow(/1–90%/);
  });

  it('happy hours', () => {
    expect(cleanHappyHours([{ days: [4, 0, 0], start: '12:00', end: '16:00', percent: '25' }])).toEqual([
      { label: 'Happy hours', days: [0, 4], start: '12:00', end: '16:00', percent: 25, activityIds: [] },
    ]);
    expect(() => cleanHappyHours([{ days: [], start: '12:00', end: '16:00', percent: 25 }])).toThrow(/day/);
    expect(() => cleanHappyHours([{ days: [1], start: '16:00', end: '12:00', percent: 25 }])).toThrow(/after/);
    expect(() => cleanHappyHours([{ days: [1], start: '12:00', end: '16:00', percent: 25, activityIds: ['x'] }], new Set(['y']))).toThrow(/this venue/);
  });

  it('station label and extra', () => {
    expect(cleanUnitPricing({ label: '  Private  room ', extraPerHour: '300' })).toEqual({ label: 'Private room', extraPerHour: 300 });
    expect(cleanUnitPricing({ extraPerHour: '' })).toEqual({ extraPerHour: null });
    expect(cleanUnitPricing({ extraPerHour: 0 })).toEqual({ extraPerHour: null });
    expect(() => cleanUnitPricing({ extraPerHour: -5 })).toThrow(RateError);
    expect(cleanUnitPricing({ name: 'x' })).toEqual({});
  });
});
