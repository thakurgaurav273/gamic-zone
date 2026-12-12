import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { appLink, sendEmail, setEmailFetch } from '../src/lib/email.js';
import { bookingConfirmedMessage, customerCodeMessage, esc, inviteMessage, resetPasswordMessage } from '../src/lib/emailTemplates.js';

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
});

describe('sendEmail', () => {
  beforeEach(() => {
    process.env.EMAIL_FROM = 'Joyrack <no-reply@rentrik.in>';
  });

  it('posts to Resend with the key, sender and both bodies', async () => {
    process.env.RESEND_API_KEY = 're_test';
    const fake = vi.fn(async () => new Response(JSON.stringify({ id: 'em_1' }), { status: 200 }));
    setEmailFetch(fake as any);
    const out = await sendEmail({ to: 'a@b.co', subject: 'Hi', html: '<p>x</p>', text: 'x' });
    expect(out.id).toBe('em_1');
    const [url, init] = fake.mock.calls[0] as any;
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers.Authorization).toBe('Bearer re_test');
    expect(JSON.parse(init.body)).toMatchObject({ from: 'Joyrack <no-reply@rentrik.in>', to: ['a@b.co'], subject: 'Hi', text: 'x' });
  });

  it('turns a Resend refusal into a clear 502', async () => {
    process.env.RESEND_API_KEY = 're_test';
    setEmailFetch((async () => new Response('{"message":"domain not verified"}', { status: 403 })) as any);
    await expect(sendEmail({ to: 'a@b.co', subject: 'Hi', html: '', text: '' })).rejects.toMatchObject({ statusCode: 502 });
  });

  it('prints instead of sending when there is no key outside production', async () => {
    delete process.env.RESEND_API_KEY;
    process.env.NODE_ENV = 'development';
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const out = await sendEmail({ to: 'a@b.co', subject: 'Hi', html: '', text: 'link' });
    expect(out.logged).toBe(true);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('refuses in production without a key, so a link is never silently dropped', async () => {
    delete process.env.RESEND_API_KEY;
    process.env.NODE_ENV = 'production';
    await expect(sendEmail({ to: 'a@b.co', subject: 'Hi', html: '', text: '' })).rejects.toMatchObject({ statusCode: 503 });
  });
});

describe('links and templates', () => {
  it('builds links on APP_URL, else the first non-wildcard FRONTEND_URL', () => {
    process.env.APP_URL = 'https://app-joyrack.rentrik.in/';
    expect(appLink('/admin/verify', { token: 'abc' })).toBe('https://app-joyrack.rentrik.in/admin/verify?token=abc');
    delete process.env.APP_URL;
    process.env.FRONTEND_URL = 'https://*.rentrik.in,https://app-joyrack.rentrik.in';
    expect(appLink('/x')).toBe('https://app-joyrack.rentrik.in/x');
  });

  it('escapes names people typed', () => {
    expect(esc('<b>"x"</b>&\'')).toBe('&lt;b&gt;&quot;x&quot;&lt;/b&gt;&amp;&#39;');
    const m = inviteMessage('a@b.co', { venueName: '<script>', inviterName: 'Eve', role: 'staff', url: 'https://x/y' });
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('&lt;script&gt;');
  });

  it('puts the link in both the HTML and the text body', () => {
    const m = resetPasswordMessage('a@b.co', { name: 'Gaurav', url: 'https://app/reset?token=t' });
    expect(m.html).toContain('https://app/reset?token=t');
    expect(m.text).toContain('https://app/reset?token=t');
  });

  it('puts the code in the subject so it shows in the inbox list', () => {
    expect(customerCodeMessage('a@b.co', { venueName: 'A3', code: '482910', minutes: 10 }).subject).toContain('482910');
  });

  it('formats a booking in the venue time zone', () => {
    const m = bookingConfirmedMessage('a@b.co', {
      venueName: 'A3',
      customerName: 'Rahul',
      activityName: 'Snooker',
      unitName: 'Table 2',
      durationMinutes: 60,
      amount: 300,
      startTime: new Date('2026-12-12T12:30:00Z'),
      timezone: 'Asia/Kolkata',
    });
    expect(m.text).toContain('Table 2');
    expect(m.text).toContain('₹300');
    expect(m.text).toMatch(/6:00\s?pm/i);
  });
});
