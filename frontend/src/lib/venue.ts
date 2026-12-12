/**
 * Which venue this browser is using.
 *
 * Players: a venue's QR code or link carries `?v=<venue-slug>`. We keep it, and every API call sends it as
 * X-Venue, so one app URL serves every venue. Without one, the API uses the install's default venue.
 * Staff: the venue they signed in to, sent as X-Tenant (the API only accepts venues they belong to).
 */
const PLAYER_KEY = 'joyrack.venue';
const STAFF_KEY = 'joyrack.staffVenue';

const SLUG = /^[a-z0-9-]{1,63}$/;

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* private mode: fall back to the default venue */
  }
};

/** Reads `?v=` (or `?venue=`) from the address bar once, at start-up. */
export function captureVenueFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const slug = (params.get('v') ?? params.get('venue'))?.trim().toLowerCase();
  if (slug && SLUG.test(slug)) setPlayerVenue(slug);
}

/** Chosen from the venue picker or a venue's QR code. Forgets the player's sign-in, which belongs to one venue. */
export function setPlayerVenue(slug: string) {
  if (!SLUG.test(slug)) return;
  const previous = read(PLAYER_KEY);
  write(PLAYER_KEY, slug);
  if (previous && previous !== slug) {
    for (const k of ['customerToken', 'customerProfile', 'currentSession']) {
      try {
        localStorage.removeItem(k);
        sessionStorage.removeItem(k);
      } catch {
        /* ignore */
      }
    }
  }
}

export const playerVenue = () => {
  const v = read(PLAYER_KEY);
  return v && SLUG.test(v) ? v : null;
};

export interface StaffVenue {
  id: string;
  name: string;
  slug: string;
}

export const staffVenue = (): StaffVenue | null => {
  try {
    const raw = read(STAFF_KEY);
    return raw ? (JSON.parse(raw) as StaffVenue) : null;
  } catch {
    return null;
  }
};

export const setStaffVenue = (venue: StaffVenue | null) => write(STAFF_KEY, venue ? JSON.stringify(venue) : null);

/** The player link for a venue, for staff to share or print as a QR code. */
export const playerLink = (slug: string) => `${window.location.origin}/?v=${encodeURIComponent(slug)}`;

/**
 * Link printed as a QR code at the venue. `branch` (entrance poster) or `table` (one station) tells the app the
 * player is on site, so their time starts as soon as they pay instead of waiting for check-in.
 */
export const qrLink = (slug: string, at: { branchId?: string | null; unitId?: string }) => {
  const url = new URL('/', window.location.origin);
  url.searchParams.set('v', slug);
  if (at.unitId) url.searchParams.set('table', at.unitId);
  else if (at.branchId) url.searchParams.set('branch', at.branchId);
  return url.toString();
};
