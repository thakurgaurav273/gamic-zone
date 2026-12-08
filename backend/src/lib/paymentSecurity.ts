import crypto from 'crypto';

/**
 * Pure helpers for Razorpay verification. Kept free of Express/Prisma so they can be
 * unit-tested directly.
 */

/** Constant-time string comparison for hex signatures. */
export const safeEqualHex = (a: string, b: string): boolean => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
};

/** Checkout handler signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export const verifyCheckoutSignature = (
  orderId: string,
  paymentId: string,
  signature: string,
  keySecret: string
): boolean => {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const expected = crypto.createHmac('sha256', keySecret).update(`${orderId}|${paymentId}`).digest('hex');
  return safeEqualHex(expected, signature);
};

/** Webhook signature: HMAC_SHA256(raw request body, webhook_secret). Must use the raw bytes. */
export const verifyWebhookSignature = (rawBody: Buffer | string, signature: string, webhookSecret: string): boolean => {
  if (!rawBody || !signature || !webhookSecret) return false;
  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  return safeEqualHex(expected, signature);
};

/** Rupees (as stored today, Float) → paise, rounded. */
export const toPaise = (rupees: number): number => Math.round(rupees * 100);

/** What a Razorpay payment must look like before we accept it for an entity. */
export const checkFetchedPayment = (
  payment: { order_id?: string; status?: string; amount?: number | string },
  expected: { orderId: string; amountPaise: number }
): string | null => {
  if (!payment) return 'Payment not found at provider';
  if (payment.order_id !== expected.orderId) return 'Payment does not belong to this order';
  if (payment.status !== 'captured' && payment.status !== 'authorized') return `Payment is ${payment.status}`;
  if (Number(payment.amount) !== expected.amountPaise) return 'Payment amount does not match';
  return null;
};
