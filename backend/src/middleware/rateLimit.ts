import rateLimit from 'express-rate-limit';

/**
 * In-memory rate limits (per process). Good enough for a single instance; switch to a
 * Redis store when the API runs on more than one instance (Phase 1).
 */
const json429 = { error: 'Too many requests. Please slow down and try again shortly.' };

/** Broad ceiling for every API call from one IP. */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: json429,
});

/** Login / registration: slows down password guessing. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait 15 minutes and try again.' },
});

/** Public write endpoints customers hit from the QR flow (bookings, orders, payments). */
export const publicWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: json429,
});
