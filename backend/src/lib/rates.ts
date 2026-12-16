/**
 * Rate card: the one place a booking's price is worked out (bookings, queue joins, walk-ins, extensions, early end).
 * Pure functions; the app asks the API for quotes (GET /api/activities/:id/quote) instead of pricing itself, so the
 * price a player sees is the price they're charged.
 *
 *   rate      = the activity's rate for that many players (player rates), else its base rate
 *   base      = rate for the duration (per minute / per hour / per fixed-length session)
 *   + station = the station's extra per hour (private room, 240Hz row...)
 *   × peak    = the activity's peak multiplier at peak hours
 *   − offer   = the best single offer: a happy hour the start time falls in, or a longer-session discount
 *               (offers never stack)
 */

export interface PlayerRate {
  players: number;
  rate: number;
}

export interface DurationDiscount {
  minMinutes: number;
  percent: number;
}

export interface HappyHour {
  label: string;
  /** 0 = Monday … 6 = Sunday */
  days: number[];
  start: string; // HH:MM
  end: string; // HH:MM, after start (same day)
  percent: number;
  /** Activity ids it applies to; empty = every activity */
  activityIds: string[];
}

export interface PricedActivity {
  id: string;
  name?: string;
  pricingType: string;
  baseRate: number;
  duration: number | null;
  peakMultiplier: number | null;
  playerRates?: unknown;
  durationDiscounts?: unknown;
}

export interface PricedUnit {
  name?: string;
  label?: string | null;
  extraPerHour?: number | null;
}

export interface QuoteLine {
  label: string;
  amount: number;
}

export interface Quote {
  amount: number;
  minutes: number;
  players: number;
  lines: QuoteLine[];
  offer: { kind: 'happy_hour' | 'long_session'; label: string; percent: number } | null;
  peak: boolean;
}

export class RateError extends Error {
  constructor(message: string, readonly field: string) {
    super(message);
  }
}

export const RATE_LIMITS = { maxPlayers: 10, rows: 10, happyHours: 10, maxPercent: 90 } as const;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

// ─── Reading stored settings (tolerant: bad rows are skipped, never thrown at players) ───────────────────

export const playerRatesOf = (a: PricedActivity): PlayerRate[] =>
  (Array.isArray(a.playerRates) ? a.playerRates : [])
    .filter((r: any) => Number.isInteger(r?.players) && r.players >= 1 && Number.isFinite(r?.rate) && r.rate >= 0)
    .map((r: any) => ({ players: r.players, rate: r.rate }))
    .sort((x, y) => x.players - y.players);

export const durationDiscountsOf = (a: PricedActivity): DurationDiscount[] =>
  (Array.isArray(a.durationDiscounts) ? a.durationDiscounts : [])
    .filter((d: any) => Number.isInteger(d?.minMinutes) && d.minMinutes > 0 && Number.isFinite(d?.percent) && d.percent > 0 && d.percent <= 90)
    .map((d: any) => ({ minMinutes: d.minMinutes, percent: d.percent }))
    .sort((x, y) => x.minMinutes - y.minMinutes);

export const happyHoursOf = (raw: unknown): HappyHour[] =>
  (Array.isArray(raw) ? raw : []).filter(
    (h: any) => Array.isArray(h?.days) && TIME.test(h?.start) && TIME.test(h?.end) && Number.isFinite(h?.percent) && h.percent > 0
  ) as HappyHour[];

/** Player counts a booking can choose: 1 (base rate) plus every count with its own rate. */
export const playerOptions = (a: PricedActivity): PlayerRate[] => {
  const rates = playerRatesOf(a);
  if (rates.length === 0) return [];
  const one = rates.find((r) => r.players === 1) ?? { players: 1, rate: a.baseRate };
  return [one, ...rates.filter((r) => r.players !== 1)];
};

/** 400-style error when the player count isn't one the venue offers. Returns the count to price with. */
export function checkPlayers(a: PricedActivity, players: unknown): number {
  const n = players === undefined || players === null || players === '' ? 1 : Number(players);
  if (!Number.isInteger(n) || n < 1 || n > RATE_LIMITS.maxPlayers) throw new RateError('Choose how many players.', 'players');
  const options = playerOptions(a);
  if (options.length === 0) return 1; // no player pricing: player count doesn't change the price
  if (!options.some((o) => o.players === n)) {
    throw new RateError(`Choose ${options.map((o) => o.players).join(', ')} players.`, 'players');
  }
  return n;
}

// ─── Time ────────────────────────────────────────────────────────────────────

/** Day (0 = Monday) and minutes since midnight in the venue's time zone. */
export function venueTime(date: Date, timeZone: string) {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  } catch {
    parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return { day: Math.max(0, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday'))), minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

export function happyHourAt(hours: HappyHour[], activityId: string, start: Date, timeZone: string): HappyHour | null {
  const { day, minutes } = venueTime(start, timeZone);
  let best: HappyHour | null = null;
  for (const h of hours) {
    if (!h.days.includes(day)) continue;
    if (h.activityIds?.length && !h.activityIds.includes(activityId)) continue;
    if (minutes < toMin(h.start) || minutes >= toMin(h.end)) continue;
    if (!best || h.percent > best.percent) best = h;
  }
  return best;
}

// ─── Quote ───────────────────────────────────────────────────────────────────

const fmtDuration = (m: number) => {
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h && r ? `${h} hr ${r} min` : h ? `${h} hr` : `${r} min`;
};

export function quote(input: {
  activity: PricedActivity;
  unit?: PricedUnit | null;
  players?: number;
  minutes: number;
  start: Date;
  peak: boolean;
  happyHours?: HappyHour[];
  timeZone: string;
}): Quote {
  const { activity: a, unit, minutes, start, peak } = input;
  const players = input.players ?? 1;
  const option = playerOptions(a).find((o) => o.players === players);
  const rate = option?.rate ?? a.baseRate;

  let base = 0;
  if (a.pricingType === 'per-minute') base = rate * minutes;
  else if (a.pricingType === 'per-hour') base = (rate * minutes) / 60;
  else if (a.pricingType === 'fixed-duration') base = rate * Math.ceil(minutes / (a.duration || 20));

  const extra = unit?.extraPerHour && unit.extraPerHour > 0 ? (unit.extraPerHour * minutes) / 60 : 0;
  const multiplier = peak && a.peakMultiplier && a.peakMultiplier > 0 ? a.peakMultiplier : 1;
  const afterPeak = (base + extra) * multiplier;

  const hh = happyHourAt(input.happyHours ?? [], a.id, start, input.timeZone);
  const long = durationDiscountsOf(a).filter((d) => minutes >= d.minMinutes).pop() ?? null;
  let offer: Quote['offer'] = null;
  if (hh && (!long || hh.percent >= long.percent)) offer = { kind: 'happy_hour', label: hh.label || 'Happy hours', percent: hh.percent };
  else if (long) offer = { kind: 'long_session', label: `${fmtDuration(long.minMinutes)}+ discount`, percent: long.percent };

  const amount = Math.round(afterPeak * (1 - (offer?.percent ?? 0) / 100));

  // Lines add up to the amount exactly: each later line absorbs the rounding of the ones before it.
  const lines: QuoteLine[] = [];
  const baseR = Math.round(base);
  const who = option && players > 1 ? `, ${players} players` : '';
  lines.push({ label: `${a.name ?? 'Play'}${who}, ${fmtDuration(minutes)}`, amount: baseR });
  let running = baseR;
  if (extra > 0) {
    const r = Math.round(base + extra) - running;
    lines.push({ label: `${unit?.label || unit?.name || 'Station'} (+₹${unit!.extraPerHour}/hr)`, amount: r });
    running += r;
  }
  if (multiplier !== 1) {
    const r = Math.round(afterPeak) - running;
    lines.push({ label: `Peak hours (×${multiplier})`, amount: r });
    running += r;
  }
  if (offer) lines.push({ label: `${offer.label} (${offer.percent}% off)`, amount: amount - running });

  return { amount, minutes, players, lines, offer, peak: multiplier !== 1 };
}

// ─── Cleaning what admins type ───────────────────────────────────────────────

const num = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : typeof v === 'number' ? v : NaN);

export function cleanPlayerRates(v: unknown): PlayerRate[] {
  if (v === null || v === undefined) return [];
  if (!Array.isArray(v)) throw new RateError('Player prices must be a list.', 'playerRates');
  const out: PlayerRate[] = [];
  for (const row of v) {
    const players = num(row?.players);
    const rate = num(row?.rate);
    if (Number.isNaN(players) && Number.isNaN(rate)) continue;
    if (!Number.isInteger(players) || players < 1 || players > RATE_LIMITS.maxPlayers) {
      throw new RateError(`Player counts go from 1 to ${RATE_LIMITS.maxPlayers}.`, 'playerRates');
    }
    if (!Number.isFinite(rate) || rate < 0 || rate > 100000) throw new RateError(`Enter a price for ${players} players.`, 'playerRates');
    if (out.some((r) => r.players === players)) throw new RateError(`${players} players is listed twice.`, 'playerRates');
    out.push({ players, rate: Math.round(rate * 100) / 100 });
  }
  if (out.length > RATE_LIMITS.rows) throw new RateError(`At most ${RATE_LIMITS.rows} player prices.`, 'playerRates');
  return out.sort((x, y) => x.players - y.players);
}

export function cleanDurationDiscounts(v: unknown): DurationDiscount[] {
  if (v === null || v === undefined) return [];
  if (!Array.isArray(v)) throw new RateError('Longer-session discounts must be a list.', 'durationDiscounts');
  const out: DurationDiscount[] = [];
  for (const row of v) {
    const minMinutes = num(row?.minMinutes);
    const percent = num(row?.percent);
    if (Number.isNaN(minMinutes) && Number.isNaN(percent)) continue;
    if (!Number.isInteger(minMinutes) || minMinutes < 1 || minMinutes > 24 * 60) {
      throw new RateError('Set how long a session must be for each discount.', 'durationDiscounts');
    }
    if (!Number.isFinite(percent) || percent <= 0 || percent > RATE_LIMITS.maxPercent) {
      throw new RateError(`Discounts are 1–${RATE_LIMITS.maxPercent}% off.`, 'durationDiscounts');
    }
    if (out.some((d) => d.minMinutes === minMinutes)) throw new RateError(`Two discounts start at ${fmtDuration(minMinutes)}.`, 'durationDiscounts');
    out.push({ minMinutes, percent: Math.round(percent) });
  }
  if (out.length > RATE_LIMITS.rows) throw new RateError(`At most ${RATE_LIMITS.rows} discounts.`, 'durationDiscounts');
  return out.sort((x, y) => x.minMinutes - y.minMinutes);
}

export function cleanHappyHours(v: unknown, activityIds?: Set<string>): HappyHour[] {
  if (v === null || v === undefined) return [];
  if (!Array.isArray(v)) throw new RateError('Happy hours must be a list.', 'happyHours');
  if (v.length > RATE_LIMITS.happyHours) throw new RateError(`At most ${RATE_LIMITS.happyHours} happy hours.`, 'happyHours');
  return v.map((h: any) => {
    const label = typeof h?.label === 'string' && h.label.trim() ? h.label.trim().slice(0, 40) : 'Happy hours';
    const days: number[] = Array.isArray(h?.days) ? [...new Set<number>(h.days.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort() : [];
    if (days.length === 0) throw new RateError(`${label}: pick at least one day.`, 'happyHours');
    if (!TIME.test(h?.start) || !TIME.test(h?.end)) throw new RateError(`${label}: set a start and end time.`, 'happyHours');
    if (toMin(h.end) <= toMin(h.start)) throw new RateError(`${label}: the end time must be after the start time.`, 'happyHours');
    const percent = num(h?.percent);
    if (!Number.isFinite(percent) || percent <= 0 || percent > RATE_LIMITS.maxPercent) {
      throw new RateError(`${label}: the discount is 1–${RATE_LIMITS.maxPercent}% off.`, 'happyHours');
    }
    const ids: string[] = Array.isArray(h?.activityIds) ? [...new Set<string>(h.activityIds.filter((x: unknown) => typeof x === 'string'))] : [];
    if (activityIds && ids.some((id) => !activityIds.has(id))) throw new RateError(`${label}: pick activities from this venue.`, 'happyHours');
    return { label, days, start: h.start, end: h.end, percent: Math.round(percent), activityIds: ids };
  });
}

export function cleanUnitPricing(body: Record<string, unknown>): { label?: string | null; extraPerHour?: number | null } {
  const out: { label?: string | null; extraPerHour?: number | null } = {};
  if (Object.prototype.hasOwnProperty.call(body, 'label')) {
    const l = typeof body.label === 'string' ? body.label.trim().replace(/\s+/g, ' ') : '';
    if (l.length > 40) throw new RateError('Station labels can be at most 40 characters.', 'label');
    out.label = l || null;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'extraPerHour')) {
    const raw = body.extraPerHour;
    if (raw === null || raw === '' || raw === undefined) out.extraPerHour = null;
    else {
      const n = num(raw);
      if (!Number.isFinite(n) || n < 0 || n > 100000) throw new RateError('Enter the extra per hour in rupees, or leave it empty.', 'extraPerHour');
      out.extraPerHour = n === 0 ? null : Math.round(n * 100) / 100;
    }
  }
  return out;
}
