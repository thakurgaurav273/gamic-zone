/**
 * Public venue page: cleaning what admins type, and checking uploaded photos. Pure functions (unit-tested).
 *
 * Every field is optional. `cleanVenueProfile` returns only the fields present in the input, ready for
 * `branch.update`, or throws `ProfileError` with a message an admin can act on.
 */

export class ProfileError extends Error {
  constructor(message: string, readonly field: string) {
    super(message);
  }
}

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export interface DayHours {
  closed: boolean;
  open: string; // HH:MM
  close: string; // HH:MM; <= open means it closes after midnight
}

export interface FaqItem {
  q: string;
  a: string;
}

export interface VenueProfileUpdate {
  about?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  mapUrl?: string | null;
  instagram?: string | null;
  hours?: DayHours[] | null;
  amenities?: string[];
  rules?: string[];
  faq?: FaqItem[];
}

export const LIMITS = {
  about: 1500,
  listItems: 20,
  listItem: 80,
  rules: 20,
  rule: 200,
  faq: 15,
  question: 150,
  answer: 600,
  features: 12,
  feature: 60,
  games: 150,
  game: 60,
  photos: 12,
  photoBytes: 3 * 1024 * 1024,
  caption: 120,
} as const;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const INSTAGRAM = /^[A-Za-z0-9._]{1,30}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const text = (v: unknown, max: number, field: string, label: string): string | null => {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string') throw new ProfileError(`${label} must be text.`, field);
  const t = v.replace(/\r\n/g, '\n').trim();
  if (t.length > max) throw new ProfileError(`${label} can be at most ${max} characters.`, field);
  return t || null;
};

/** Trimmed, single-spaced, de-duplicated (case-insensitive), empties dropped. */
export const cleanList = (v: unknown, maxItems: number, maxLen: number, field: string, label: string): string[] => {
  if (v === null || v === undefined) return [];
  const raw = typeof v === 'string' ? v.split('\n') : v;
  if (!Array.isArray(raw)) throw new ProfileError(`${label} must be a list.`, field);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') throw new ProfileError(`${label} must be a list of text.`, field);
    const t = item.trim().replace(/\s+/g, ' ');
    if (!t) continue;
    if (t.length > maxLen) throw new ProfileError(`Each item in ${label.toLowerCase()} can be at most ${maxLen} characters.`, field);
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  if (out.length > maxItems) throw new ProfileError(`${label}: at most ${maxItems} items.`, field);
  return out;
};

/**
 * Phone as shown and dialled: keeps a leading + and digits. A bare 10-digit Indian mobile stays as typed.
 * WhatsApp needs the country code (wa.me/<digits>), so a 10-digit number gets India's 91.
 */
export const cleanPhone = (v: unknown, field: 'phone' | 'whatsapp'): string | null => {
  const label = field === 'phone' ? 'Phone' : 'WhatsApp number';
  const t = text(v, 30, field, label);
  if (!t) return null;
  const plus = t.startsWith('+');
  const digits = t.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) throw new ProfileError(`Enter a valid ${label.toLowerCase()}.`, field);
  if (field === 'whatsapp') {
    if (digits.length === 10 && !plus) return `91${digits}`;
    if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
    return digits;
  }
  return plus ? `+${digits}` : digits;
};

export const cleanUrl = (v: unknown, field: string, label: string): string | null => {
  const t = text(v, 500, field, label);
  if (!t) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
  } catch {
    throw new ProfileError(`${label} doesn't look like a link.`, field);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new ProfileError(`${label} must be a web link.`, field);
  url.protocol = 'https:';
  return url.toString();
};

export const cleanHours = (v: unknown): DayHours[] | null => {
  if (v === null || v === undefined) return null;
  if (!Array.isArray(v) || v.length !== 7) throw new ProfileError('Opening hours need all seven days.', 'hours');
  return v.map((d: any, i) => {
    const day = DAYS[i];
    if (!d || typeof d !== 'object') throw new ProfileError(`Opening hours: ${day} is missing.`, 'hours');
    const closed = Boolean(d.closed);
    const open = typeof d.open === 'string' ? d.open : '';
    const close = typeof d.close === 'string' ? d.close : '';
    if (!closed && (!TIME.test(open) || !TIME.test(close))) {
      throw new ProfileError(`Opening hours: set ${day}'s opening and closing time, or mark it closed.`, 'hours');
    }
    return { closed, open: TIME.test(open) ? open : '11:00', close: TIME.test(close) ? close : '23:00' };
  });
};

export const cleanFaq = (v: unknown): FaqItem[] => {
  if (v === null || v === undefined) return [];
  if (!Array.isArray(v)) throw new ProfileError('Questions must be a list.', 'faq');
  const out: FaqItem[] = [];
  for (const item of v) {
    const q = text(item?.q, LIMITS.question, 'faq', 'A question');
    const a = text(item?.a, LIMITS.answer, 'faq', 'An answer');
    if (!q && !a) continue;
    if (!q || !a) throw new ProfileError('Every question needs an answer (or remove it).', 'faq');
    out.push({ q, a });
  }
  if (out.length > LIMITS.faq) throw new ProfileError(`At most ${LIMITS.faq} questions.`, 'faq');
  return out;
};

export function cleanVenueProfile(body: Record<string, unknown>): VenueProfileUpdate {
  const out: VenueProfileUpdate = {};
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);
  if (has('about')) out.about = text(body.about, LIMITS.about, 'about', 'About');
  if (has('phone')) out.phone = cleanPhone(body.phone, 'phone');
  if (has('whatsapp')) out.whatsapp = cleanPhone(body.whatsapp, 'whatsapp');
  if (has('email')) {
    const e = text(body.email, 120, 'email', 'Email');
    if (e && !EMAIL.test(e)) throw new ProfileError('Enter a valid email address.', 'email');
    out.email = e ? e.toLowerCase() : null;
  }
  if (has('mapUrl')) out.mapUrl = cleanUrl(body.mapUrl, 'mapUrl', 'Map link');
  if (has('instagram')) {
    let h = text(body.instagram, 200, 'instagram', 'Instagram');
    if (h) {
      h = h.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '');
      if (!INSTAGRAM.test(h)) throw new ProfileError('Enter your Instagram handle, like @yourcafe.', 'instagram');
    }
    out.instagram = h;
  }
  if (has('hours')) out.hours = cleanHours(body.hours);
  if (has('amenities')) out.amenities = cleanList(body.amenities, LIMITS.listItems, LIMITS.listItem, 'amenities', 'Amenities');
  if (has('rules')) out.rules = cleanList(body.rules, LIMITS.rules, LIMITS.rule, 'rules', 'House rules');
  if (has('faq')) out.faq = cleanFaq(body.faq);
  return out;
}

/** Specs and game list of an activity (Stations & pricing). Only keys present in the body. */
export function cleanActivityExtras(body: Record<string, unknown>): { features?: string[]; games?: string[] } {
  const out: { features?: string[]; games?: string[] } = {};
  if (Object.prototype.hasOwnProperty.call(body, 'features')) {
    out.features = cleanList(body.features, LIMITS.features, LIMITS.feature, 'features', 'Setup details');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'games')) {
    out.games = cleanList(body.games, LIMITS.games, LIMITS.game, 'games', 'Games');
  }
  return out;
}

// ─── Photos ─────────────────────────────────────────────────────────────────

export interface ImageInfo {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  width: number;
  height: number;
}

/**
 * Type and size from the file's own bytes (never the browser's claimed type). Null when it isn't a JPEG, PNG or
 * WebP we can read, so nothing else (SVG, HTML, a renamed script) is ever stored or served as an image.
 */
export function readImageInfo(buf: Buffer): ImageInfo | null {
  if (buf.length < 24) return null;
  // PNG: signature, then IHDR width/height
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    if (buf.toString('ascii', 12, 16) !== 'IHDR') return null;
    return ok('image/png', buf.readUInt32BE(16), buf.readUInt32BE(20));
  }
  // WebP: RIFF....WEBP + VP8 / VP8L / VP8X chunk
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP' && buf.length >= 30) {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8 ') return ok('image/webp', buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff);
    if (chunk === 'VP8L') {
      const b = buf.readUInt32LE(21);
      return ok('image/webp', (b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1);
    }
    if (chunk === 'VP8X') return ok('image/webp', buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1);
    return null;
  }
  // JPEG: walk markers to the first start-of-frame
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) return null;
      const marker = buf[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const len = buf.readUInt16BE(i + 2);
      const sof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (sof) return ok('image/jpeg', buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5));
      i += 2 + len;
    }
    return null;
  }
  return null;
}

const ok = (mime: ImageInfo['mime'], width: number, height: number): ImageInfo | null =>
  width > 0 && height > 0 && width <= 10000 && height <= 10000 ? { mime, width, height } : null;
