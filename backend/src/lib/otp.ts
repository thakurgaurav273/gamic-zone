import crypto from 'crypto';
import { redisUtils } from '../config/redis.js';
import { AppError } from '../middleware/errorHandler.js';
import { maskPhone } from './phone.js';
import { emailAvailable, sendEmail } from './email.js';
import { customerCodeMessage } from './emailTemplates.js';

/**
 * One-time codes for customer sign-in.
 *
 * Provider is chosen with OTP_PROVIDER:
 *   dev     fixed code (OTP_DEV_CODE, default 123456), printed in the server log. Default outside production.
 *   msg91 / twilio / whatsapp   reserved slots: add the provider here and its keys to .env.
 * In production nothing is enabled unless OTP_PROVIDER is set, so a fixed code can't go live by accident.
 *
 * Email codes (requestEmailCode / verifyEmailCode) are always random and go out through Resend (lib/email.ts).
 */
export interface OtpProvider {
  name: string;
  send(phone: string, code: string): Promise<void>;
}

const devProvider: OtpProvider = {
  name: 'dev',
  async send(phone, code) {
    console.log(`🔑 [otp:dev] Sign-in code for ${maskPhone(phone)} is ${code}`);
  },
};

export function otpProvider(): OtpProvider | null {
  const configured = (process.env.OTP_PROVIDER || '').trim().toLowerCase();
  const name = configured || (process.env.NODE_ENV === 'production' ? '' : 'dev');
  if (name === 'dev') return devProvider;
  // Future: if (name === 'msg91') return msg91Provider; etc.
  return null;
}

const CODE_TTL_SECONDS = 5 * 60;
const RESEND_COOLDOWN_SECONDS = 30;
const MAX_ATTEMPTS = 5;

const devCode = () => (process.env.OTP_DEV_CODE || '123456').trim();
const codeKey = (tenantId: string, phone: string) => `otp:${tenantId}:${phone}`;
const cooldownKey = (tenantId: string, phone: string) => `otp:cooldown:${tenantId}:${phone}`;
const hashCode = (phone: string, code: string) =>
  crypto.createHash('sha256').update(`${phone}:${code}`, 'utf8').digest('hex');

interface StoredCode {
  hash: string;
  attempts: number;
  expiresAt: number;
}

/** Codes for phone `phone` and email `email` never share a slot. */
const emailSlot = (email: string) => `e:${email}`;

async function startCode(tenantId: string, slot: string, code: string, ttlSeconds: number) {
  const fresh = await redisUtils.acquireLock(cooldownKey(tenantId, slot), '1', RESEND_COOLDOWN_SECONDS);
  if (!fresh) {
    throw new AppError(`Please wait ${RESEND_COOLDOWN_SECONDS} seconds before asking for another code.`, 429);
  }
  const stored: StoredCode = { hash: hashCode(slot, code), attempts: 0, expiresAt: Date.now() + ttlSeconds * 1000 };
  await redisUtils.setCache(codeKey(tenantId, slot), stored, ttlSeconds);
}

/** Sends a code. Returns whether the dev provider is in use (the UI shows a hint then). */
export async function requestOtp(tenantId: string, phone: string): Promise<{ devMode: boolean; expiresInSeconds: number }> {
  const provider = otpProvider();
  if (!provider) {
    throw new AppError('Phone sign-in is not set up yet. Sign in with your email instead.', 503);
  }
  const code = provider.name === 'dev' ? devCode() : String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await startCode(tenantId, phone, code, CODE_TTL_SECONDS);
  await provider.send(phone, code);
  return { devMode: provider.name === 'dev', expiresInSeconds: CODE_TTL_SECONDS };
}

/** Throws unless `code` is the live code for this phone. A code works once. */
export async function verifyOtp(tenantId: string, phone: string, code: string): Promise<void> {
  return checkCode(tenantId, phone, code);
}

const EMAIL_CODE_TTL_SECONDS = 10 * 60;

/** Emails a random 6-digit sign-in code. */
export async function requestEmailCode(
  tenantId: string,
  email: string,
  venueName: string
): Promise<{ expiresInSeconds: number }> {
  if (!emailAvailable()) {
    throw new AppError('Email sign-in is not set up on this server yet.', 503);
  }
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await startCode(tenantId, emailSlot(email), code, EMAIL_CODE_TTL_SECONDS);
  try {
    await sendEmail(customerCodeMessage(email, { venueName, code, minutes: EMAIL_CODE_TTL_SECONDS / 60 }));
  } catch (error) {
    // Let them retry straight away: nothing reached them.
    await redisUtils.delete(cooldownKey(tenantId, emailSlot(email)));
    await redisUtils.delete(codeKey(tenantId, emailSlot(email)));
    throw error;
  }
  return { expiresInSeconds: EMAIL_CODE_TTL_SECONDS };
}

export async function verifyEmailCode(tenantId: string, email: string, code: string): Promise<void> {
  return checkCode(tenantId, emailSlot(email), code);
}

async function checkCode(tenantId: string, slot: string, code: string): Promise<void> {
  const key = codeKey(tenantId, slot);
  const stored = await redisUtils.getCache<StoredCode>(key);
  if (!stored || stored.expiresAt <= Date.now()) {
    throw new AppError('That code has expired. Ask for a new one.', 400);
  }
  if (stored.attempts >= MAX_ATTEMPTS) {
    await redisUtils.delete(key);
    throw new AppError('Too many wrong codes. Ask for a new one.', 429);
  }

  const given = Buffer.from(hashCode(slot, String(code ?? '').trim()), 'utf8');
  const expected = Buffer.from(stored.hash, 'utf8');
  const ok = given.length === expected.length && crypto.timingSafeEqual(given, expected);

  if (!ok) {
    const ttl = Math.max(1, Math.ceil((stored.expiresAt - Date.now()) / 1000));
    await redisUtils.setCache(key, { ...stored, attempts: stored.attempts + 1 }, ttl);
    const left = MAX_ATTEMPTS - stored.attempts - 1;
    throw new AppError(left > 0 ? `That code isn't right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Ask for a new one.', 400);
  }

  await redisUtils.delete(key);
}
