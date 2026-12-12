/**
 * Transactional email through Resend (https://resend.com/docs/api-reference/emails/send-email).
 *
 *   RESEND_API_KEY   required to send. Without it: outside production the email is printed to the server log,
 *                    in production nothing is sent (and auth flows that need email say so).
 *   EMAIL_FROM       sender, e.g. "Joyrack <no-reply@rentrik.in>" (the domain must be verified in Resend).
 *   EMAIL_REPLY_TO   optional reply-to address.
 *   APP_URL          public URL of the app, used for links in emails (default: first FRONTEND_URL entry).
 */
import { AppError } from '../middleware/errorHandler.js';

export interface EmailMessage {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

export const emailFrom = () => process.env.EMAIL_FROM?.trim() || 'Joyrack <no-reply@rentrik.in>';

/** True when emails really leave the server. */
export const emailEnabled = () => Boolean(process.env.RESEND_API_KEY?.trim());

/** True when emails can at least be read somewhere (sent, or printed to the dev log). */
export const emailAvailable = () => emailEnabled() || process.env.NODE_ENV !== 'production';

export function appUrl(): string {
  const explicit = process.env.APP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  const first = (process.env.FRONTEND_URL || '')
    .split(',')
    .map((s) => s.trim())
    .find((s) => s && !s.includes('*'));
  return (first || 'http://localhost:8081').replace(/\/+$/, '');
}

/** Absolute link into the app. */
export const appLink = (path: string, params: Record<string, string> = {}) => {
  const url = new URL(path, `${appUrl()}/`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
};

type Fetch = typeof fetch;
let fetchImpl: Fetch = (...args) => fetch(...args);
/** For tests. */
export const setEmailFetch = (f: Fetch) => {
  fetchImpl = f;
};

/**
 * Sends an email. Throws AppError(503) when email isn't configured in production, AppError(502) when Resend
 * refuses it, so auth endpoints can tell the user. Callers that must not fail (notifications) use `sendEmailQuietly`.
 */
export async function sendEmail(msg: EmailMessage): Promise<{ id: string | null; logged?: boolean }> {
  const to = Array.isArray(msg.to) ? msg.to : [msg.to];
  if (to.length === 0) return { id: null };

  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    if (process.env.NODE_ENV === 'production') {
      throw new AppError('Email is not set up on this server yet. Ask the venue for help.', 503);
    }
    console.log(`✉️  [email:dev] To ${to.join(', ')} — ${msg.subject}\n${msg.text}\n`);
    return { id: null, logged: true };
  }

  const replyTo = msg.replyTo || process.env.EMAIL_REPLY_TO?.trim() || undefined;
  let res: Response;
  try {
    res = await fetchImpl(RESEND_ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: emailFrom(),
        to,
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
  } catch (error) {
    console.error('✉️  Resend unreachable:', error);
    throw new AppError("We couldn't send the email. Please try again in a minute.", 502);
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error(`✉️  Resend refused the email (${res.status}): ${body.slice(0, 300)}`);
    throw new AppError("We couldn't send the email. Please try again in a minute.", 502);
  }
  const data = (await res.json().catch(() => ({}))) as { id?: string };
  return { id: data.id ?? null };
}

/** Fire-and-forget: notifications must never break the request that triggered them. */
export function sendEmailQuietly(msg: EmailMessage): void {
  if (!emailAvailable()) return;
  sendEmail(msg).catch((error) => console.error('✉️  Notification email failed:', error?.message ?? error));
}
