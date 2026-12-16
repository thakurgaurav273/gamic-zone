/**
 * Prices a booking with its venue's rate card: happy hours and time zone come from the venue, everything else
 * from the activity and station. Every place that charges for play time goes through here.
 */
import type { Prisma } from '@prisma/client';
import { basePrisma } from '../config/database.js';
import { AppError } from '../middleware/errorHandler.js';
import { businessTimeZone, isPeakHour } from './pricing.js';
import { RateError, checkPlayers, happyHoursOf, quote, type PricedActivity, type PricedUnit, type Quote } from './rates.js';

interface VenueRates {
  happyHours: ReturnType<typeof happyHoursOf>;
  timeZone: string;
}

const cache = new Map<string, { at: number; value: VenueRates }>();
const TTL_MS = 15_000;

export async function venueRates(tenantId: string | null | undefined): Promise<VenueRates> {
  const fallback = { happyHours: [], timeZone: businessTimeZone() };
  if (!tenantId) return fallback;
  const hit = cache.get(tenantId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const [tenant, branch] = await Promise.all([
    basePrisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }),
    basePrisma.branch.findFirst({
      where: { tenantId, status: 'active' }, orderBy: { createdAt: 'asc' }, select: { timezone: true, happyHours: true },
    }),
  ]);
  const value = {
    happyHours: happyHoursOf(branch?.happyHours),
    timeZone: branch?.timezone || tenant?.timezone || businessTimeZone(),
  };
  cache.set(tenantId, { at: Date.now(), value });
  return value;
}

/** After an admin edits happy hours, so the next quote uses them. */
export const forgetVenueRates = (tenantId: string) => cache.delete(tenantId);

export async function priceBooking(args: {
  activity: PricedActivity & { tenantId?: string | null };
  unit?: PricedUnit | null;
  players?: number;
  minutes: number;
  start?: Date;
}): Promise<Quote> {
  const start = args.start ?? new Date();
  const { happyHours, timeZone } = await venueRates(args.activity.tenantId);
  return quote({
    activity: args.activity, unit: args.unit ?? null, players: args.players ?? 1, minutes: args.minutes, start,
    peak: isPeakHour(start, timeZone), happyHours, timeZone,
  });
}

/** Player count from a request body, as a 400 the app can show. */
export function playersFrom(activity: PricedActivity, raw: unknown): number {
  try {
    return checkPlayers(activity, raw);
  } catch (e) {
    if (e instanceof RateError) throw new AppError(e.message, 400, 'invalid_players', { field: e.field });
    throw e;
  }
}

/** What bookings and sessions keep about their price (receipts, staff screens). */
export const priceSnapshot = (q: Quote): Prisma.InputJsonValue => ({ lines: q.lines, offer: q.offer, peak: q.peak }) as unknown as Prisma.InputJsonValue;
