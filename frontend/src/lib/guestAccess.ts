/**
 * Guest access tokens kept by the customer's browser.
 *
 * The server returns `accessToken` once when a booking, order or session is created. We keep
 * every token this device has received and send them with API calls (`X-Guest-Tokens`) and
 * socket subscriptions, so the server can tell the customer's own bookings apart from anyone
 * else's without an account or login.
 */
const STORAGE_KEY = 'a3_guest_tokens';
const MAX_TOKENS = 30; // the server reads at most 30

interface StoredToken {
  id: string;
  token: string;
  savedAt: number;
}

const read = (): StoredToken[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((t) => t && typeof t.token === 'string') : [];
  } catch {
    return [];
  }
};

const write = (tokens: StoredToken[]) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens.slice(0, MAX_TOKENS)));
  } catch {
    // Storage full or blocked (private mode): the booking still works in this tab via memory.
  }
};

/** Remember the token the server issued for a booking/order/session. Newest first. */
export const saveGuestToken = (id: string | undefined, token: string | undefined) => {
  if (!id || !token) return;
  const rest = read().filter((t) => t.id !== id && t.token !== token);
  write([{ id, token, savedAt: Date.now() }, ...rest]);
};

/** All tokens this device holds, newest first. */
export const allGuestTokens = (): string[] => read().map((t) => t.token);

/** Header value for API calls, or undefined when the device holds no tokens. */
export const guestTokensHeader = (): string | undefined => {
  const tokens = allGuestTokens();
  return tokens.length > 0 ? tokens.join(',') : undefined;
};
