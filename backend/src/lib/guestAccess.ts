import crypto from 'crypto';

/**
 * Guest access tokens.
 *
 * Customers never create an account. When they create a booking, order or session, the
 * server issues a random token, returns it once, and stores only its SHA-256 hash. The
 * customer's browser keeps the token and sends it back (header `X-Guest-Tokens`, or in
 * socket payloads) to act on that booking: end/pause a session, vote, receive private updates.
 * Knowing a phone number or an id is no longer enough.
 */

export const GUEST_TOKEN_HEADER = 'x-guest-tokens';
const MAX_TOKENS = 30;
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{32,128}$/;

export const hashGuestToken = (token: string): string =>
  crypto.createHash('sha256').update(token, 'utf8').digest('hex');

/** New random token (256 bits) and the hash to store. */
export const issueGuestToken = (): { token: string; hash: string } => {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashGuestToken(token) };
};

/** Accepts a comma-separated header value or an array; keeps only well-formed tokens. */
export const parseGuestTokens = (raw: unknown): string[] => {
  const values = Array.isArray(raw) ? raw.join(',') : typeof raw === 'string' ? raw : '';
  return values
    .split(',')
    .map((t) => t.trim())
    .filter((t) => TOKEN_SHAPE.test(t))
    .slice(0, MAX_TOKENS);
};

/** True when any presented token hashes to the stored hash (constant-time compare). */
export const guestTokensMatch = (storedHash: string | null | undefined, tokens: string[]): boolean => {
  if (!storedHash || tokens.length === 0) return false;
  const stored = Buffer.from(storedHash, 'utf8');
  return tokens.some((t) => {
    const candidate = Buffer.from(hashGuestToken(t), 'utf8');
    return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
  });
};
