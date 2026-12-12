/**
 * Email templates. Plain tables and inline styles only: that is what email clients render reliably.
 * Every value that came from a user goes through `esc`.
 */
import type { EmailMessage } from './email.js';

export const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const INK = '#141826';
const MUTED = '#5B6275';
const NIGHT = '#0B0D17';
const CYAN = '#66FEFF';

interface Layout {
  preheader: string;
  heading: string;
  /** Paragraphs as trusted HTML (escape user values before passing them in). */
  body: string[];
  button?: { label: string; url: string };
  /** Shown big and monospaced, for sign-in codes. */
  code?: string;
  /** Key/value rows, e.g. a booking summary. Values are escaped here. */
  rows?: [string, string][];
  footnote?: string;
  venueName?: string;
}

function layout(l: Layout): string {
  const rows = l.rows?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;border-top:1px solid #E6E8EF">
${l.rows
  .map(
    ([k, v]) => `<tr><td style="padding:10px 0;border-bottom:1px solid #E6E8EF;color:${MUTED};font-size:14px">${esc(k)}</td>
<td align="right" style="padding:10px 0;border-bottom:1px solid #E6E8EF;color:${INK};font-size:14px;font-weight:600">${esc(v)}</td></tr>`
  )
  .join('\n')}
</table>`
    : '';
  const button = l.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr>
<td style="background:${CYAN};border-radius:6px"><a href="${esc(l.button.url)}" style="display:inline-block;padding:13px 22px;color:${NIGHT};font-size:15px;font-weight:700;text-decoration:none">${esc(l.button.label)}</a></td>
</tr></table>
<p style="margin:0 0 20px;color:${MUTED};font-size:13px;line-height:1.5">Button not working? Paste this link into your browser:<br><a href="${esc(l.button.url)}" style="color:${MUTED};word-break:break-all">${esc(l.button.url)}</a></p>`
    : '';
  const code = l.code
    ? `<p style="margin:4px 0 24px;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:32px;letter-spacing:8px;font-weight:700;color:${INK}">${esc(l.code)}</p>`
    : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(l.heading)}</title></head>
<body style="margin:0;padding:0;background:#F2F3F7">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(l.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F2F3F7;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:10px;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<tr><td style="background:${NIGHT};padding:18px 28px">
<span style="color:#FFFFFF;font-size:18px;font-weight:800;letter-spacing:-0.3px">Joy<span style="color:${CYAN}">rack</span></span>${
    l.venueName ? `<span style="color:#9AA3B8;font-size:13px;padding-left:10px">${esc(l.venueName)}</span>` : ''
  }
</td></tr>
<tr><td style="padding:28px 28px 8px">
<h1 style="margin:0 0 14px;color:${INK};font-size:21px;line-height:1.3">${esc(l.heading)}</h1>
${l.body.map((p) => `<p style="margin:0 0 16px;color:${INK};font-size:15px;line-height:1.55">${p}</p>`).join('\n')}
${code}${rows}${button}
</td></tr>
${l.footnote ? `<tr><td style="padding:0 28px 26px;color:${MUTED};font-size:12px;line-height:1.5">${l.footnote}</td></tr>` : ''}
</table>
</td></tr></table>
</body></html>`;
}

const text = (lines: (string | false | undefined | null)[]) => lines.filter(Boolean).join('\n\n');

const IGNORE = "If you didn't ask for this, you can ignore this email.";

export function verifyEmailMessage(to: string, p: { name: string; venueName: string; url: string }): EmailMessage {
  return {
    to,
    subject: 'Confirm your email for Joyrack',
    html: layout({
      preheader: `Confirm your email to open ${p.venueName} on Joyrack.`,
      heading: 'Confirm your email',
      body: [`Hi ${esc(p.name)}, confirm this address to finish setting up <b>${esc(p.venueName)}</b> on Joyrack.`],
      button: { label: 'Confirm email', url: p.url },
      footnote: `The link works for 48 hours. ${IGNORE}`,
    }),
    text: text([`Hi ${p.name},`, `Confirm your email to finish setting up ${p.venueName} on Joyrack:`, p.url, `The link works for 48 hours. ${IGNORE}`]),
  };
}

export function changeEmailMessage(to: string, p: { name: string; url: string }): EmailMessage {
  return {
    to,
    subject: 'Confirm your new email for Joyrack',
    html: layout({
      preheader: 'Confirm this address to use it for your Joyrack sign-in.',
      heading: 'Confirm your new email',
      body: [`Hi ${esc(p.name)}, confirm this address to use it for signing in and password resets.`],
      button: { label: 'Confirm email', url: p.url },
      footnote: `The link works for 48 hours. ${IGNORE}`,
    }),
    text: text([`Hi ${p.name},`, 'Confirm this address to use it for signing in:', p.url, IGNORE]),
  };
}

export function resetPasswordMessage(to: string, p: { name: string; url: string }): EmailMessage {
  return {
    to,
    subject: 'Reset your Joyrack password',
    html: layout({
      preheader: 'Choose a new password for your Joyrack account.',
      heading: 'Reset your password',
      body: [`Hi ${esc(p.name)}, someone asked to reset the password for this account. Choose a new one below.`],
      button: { label: 'Choose a new password', url: p.url },
      footnote: `The link works for 1 hour and only once. ${IGNORE} Your password stays the same.`,
    }),
    text: text([`Hi ${p.name},`, 'Choose a new password for your Joyrack account:', p.url, 'The link works for 1 hour and only once.', IGNORE]),
  };
}

const ROLE_LABEL: Record<string, string> = { admin: 'an admin', staff: 'staff', chef: 'kitchen staff' };

export function inviteMessage(to: string, p: { venueName: string; inviterName: string; role: string; url: string }): EmailMessage {
  const role = ROLE_LABEL[p.role] ?? p.role;
  return {
    to,
    subject: `${p.inviterName} invited you to ${p.venueName} on Joyrack`,
    html: layout({
      preheader: `Join ${p.venueName} as ${role}.`,
      heading: `Join ${p.venueName}`,
      body: [`${esc(p.inviterName)} added you to <b>${esc(p.venueName)}</b> as ${esc(role)}. Set up your sign-in to get started.`],
      button: { label: 'Accept invite', url: p.url },
      footnote: `The invite works for 7 days. If you weren't expecting it, you can ignore this email.`,
      venueName: p.venueName,
    }),
    text: text([`${p.inviterName} added you to ${p.venueName} on Joyrack as ${role}.`, 'Accept the invite:', p.url, 'The invite works for 7 days.']),
  };
}

export function customerCodeMessage(to: string, p: { venueName: string; code: string; minutes: number }): EmailMessage {
  return {
    to,
    subject: `${p.code} is your ${p.venueName} sign-in code`,
    html: layout({
      preheader: `Your code works for ${p.minutes} minutes.`,
      heading: 'Your sign-in code',
      body: [`Enter this code to sign in at ${esc(p.venueName)}.`],
      code: p.code,
      footnote: `The code works for ${p.minutes} minutes. Never share it: ${esc(p.venueName)} staff will never ask for it. ${IGNORE}`,
      venueName: p.venueName,
    }),
    text: text([`Your ${p.venueName} sign-in code is ${p.code}.`, `It works for ${p.minutes} minutes. Never share it.`, IGNORE]),
  };
}

export interface BookingSummary {
  venueName: string;
  customerName: string;
  activityName: string;
  unitName?: string | null;
  durationMinutes?: number | null;
  amount?: number | null;
  startTime?: Date | null;
  checkInBy?: Date | null;
  timezone: string;
  url?: string;
}

const money = (n: number | null | undefined) =>
  n == null ? '' : `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const when = (d: Date | null | undefined, timeZone: string) =>
  d
    ? new Intl.DateTimeFormat('en-IN', { timeZone, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(d)
    : '';

function bookingRows(b: BookingSummary): [string, string][] {
  const rows: [string, string][] = [['Activity', b.activityName]];
  if (b.unitName) rows.push(['Station', b.unitName]);
  if (b.durationMinutes) rows.push(['Time', `${b.durationMinutes} min`]);
  if (b.startTime) rows.push(['Starts', when(b.startTime, b.timezone)]);
  if (b.amount != null) rows.push(['Paid', money(b.amount)]);
  return rows;
}

export function bookingConfirmedMessage(to: string, b: BookingSummary): EmailMessage {
  const held = b.checkInBy ? `We're holding your station until ${when(b.checkInBy, b.timezone)}. Check in at the counter to start your time.` : '';
  return {
    to,
    subject: `Booked: ${b.activityName} at ${b.venueName}`,
    html: layout({
      preheader: held || `Your ${b.activityName} booking is confirmed.`,
      heading: "You're booked",
      body: [`Hi ${esc(b.customerName)}, your booking at ${esc(b.venueName)} is confirmed.`, ...(held ? [esc(held)] : [])],
      rows: bookingRows(b),
      button: b.url ? { label: 'View booking', url: b.url } : undefined,
      footnote: 'Show this email or your booking page at the counter if you are asked for it.',
      venueName: b.venueName,
    }),
    text: text([
      `Hi ${b.customerName}, your booking at ${b.venueName} is confirmed.`,
      held,
      bookingRows(b).map(([k, v]) => `${k}: ${v}`).join('\n'),
      b.url && `View booking: ${b.url}`,
    ]),
  };
}

export function newBookingAlertMessage(to: string[], b: BookingSummary & { customerPhone?: string | null; remote: boolean; adminUrl: string }): EmailMessage {
  const rows: [string, string][] = [['Customer', b.customerName], ...(b.customerPhone ? [['Phone', b.customerPhone] as [string, string]] : []), ...bookingRows(b)];
  const lead = b.remote
    ? `${esc(b.customerName)} booked from outside the venue. The station is held until they check in${b.checkInBy ? ` (by ${esc(when(b.checkInBy, b.timezone))})` : ''}.`
    : `${esc(b.customerName)} paid and started a session.`;
  return {
    to,
    subject: `New booking: ${b.activityName}${b.unitName ? `, ${b.unitName}` : ''} (${money(b.amount)})`,
    html: layout({
      preheader: `${b.customerName} booked ${b.activityName}.`,
      heading: 'New booking',
      body: [lead],
      rows,
      button: { label: 'Open sessions', url: b.adminUrl },
      footnote: 'You get this because you are an admin of this venue on Joyrack.',
      venueName: b.venueName,
    }),
    text: text([`New booking at ${b.venueName}.`, rows.map(([k, v]) => `${k}: ${v}`).join('\n'), `Open sessions: ${b.adminUrl}`]),
  };
}
