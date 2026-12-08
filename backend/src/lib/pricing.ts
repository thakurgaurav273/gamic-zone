import type { Activity } from '@prisma/client';

type PricedActivity = Pick<Activity, 'pricingType' | 'baseRate' | 'duration' | 'peakMultiplier'>;

export const calculateActivityPrice = (
  activity: PricedActivity,
  duration: number,
  isPeakHour: boolean = false
): number => {
  let basePrice = 0;

  if (activity.pricingType === 'per-minute') {
    basePrice = activity.baseRate * duration;
  } else if (activity.pricingType === 'per-hour') {
    const hours = duration / 60;
    basePrice = activity.baseRate * hours;
  } else if (activity.pricingType === 'fixed-duration') {
    const sessions = Math.ceil(duration / (activity.duration || 20));
    basePrice = activity.baseRate * sessions;
  }

  if (isPeakHour && activity.peakMultiplier) {
    basePrice = basePrice * activity.peakMultiplier;
  }

  return Math.round(basePrice);
};

/** Venue time zone; until branches carry their own (Phase 1), one zone per deployment. */
export const businessTimeZone = (): string => process.env.BUSINESS_TIMEZONE || 'Asia/Kolkata';

/** Hour (0-23) and weekday (0=Sun..6=Sat) of `date` in the venue's time zone, not the server's. */
export const localHourAndDay = (date: Date, timeZone: string = businessTimeZone()) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Sun';
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(weekday);
  return { hour, day };
};

/** Peak = Fri, Sat, Sun from 18:00 to 21:59 venue time. */
export const isPeakHour = (date: Date = new Date(), timeZone: string = businessTimeZone()): boolean => {
  const { hour, day } = localHourAndDay(date, timeZone);
  const isWeekend = day === 5 || day === 6 || day === 0;
  return isWeekend && hour >= 18 && hour < 22;
};
