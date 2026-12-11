/**
 * Which browser origins may call the API (and open a socket).
 *
 * FRONTEND_URL takes a comma-separated list. An entry starting with "*." allows that domain's
 * subdomains, so every venue on its own subdomain works without a code change:
 *   FRONTEND_URL=https://app.rentrik.in,https://*.rentrik.in
 * Requests with no Origin header (server-to-server, Razorpay webhooks, curl) are always allowed;
 * CORS only governs browsers.
 */
export interface OriginRule {
  protocol: string;
  host: string;
  wildcard: boolean;
}

export function parseOrigins(raw: string | undefined, fallback = 'http://localhost:5173'): OriginRule[] {
  return (raw || fallback)
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .map((entry) => {
      const m = entry.match(/^(https?):\/\/(\*\.)?([^/]+)$/i);
      if (!m) return null;
      return { protocol: m[1].toLowerCase(), wildcard: Boolean(m[2]), host: m[3].toLowerCase() };
    })
    .filter((r): r is OriginRule => r !== null);
}

export function originAllowed(origin: string | undefined, rules: OriginRule[]): boolean {
  if (!origin) return true;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  const protocol = url.protocol.replace(':', '').toLowerCase();
  const host = url.host.toLowerCase();
  return rules.some((r) =>
    r.protocol === protocol && (r.wildcard ? host.endsWith(`.${r.host}`) : host === r.host),
  );
}

/** For the `cors` package and socket.io: (origin, callback) => callback(null, allowed). */
export function corsOrigin(rules: OriginRule[] = parseOrigins(process.env.FRONTEND_URL)) {
  return (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) =>
    callback(null, originAllowed(origin, rules));
}
