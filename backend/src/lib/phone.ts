/**
 * Indian mobile numbers, stored as the 10-digit national number (digits only), the same shape
 * bookings already use for customerPhone. Returns null for anything that isn't a mobile number.
 */
export function normalizePhone(input: unknown): string | null {
  if (typeof input !== 'string' && typeof input !== 'number') return null;
  let digits = String(input).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** "98•••••210" for logs. */
export const maskPhone = (phone: string): string =>
  phone.length >= 5 ? `${phone.slice(0, 2)}${'•'.repeat(phone.length - 5)}${phone.slice(-3)}` : '•••';
