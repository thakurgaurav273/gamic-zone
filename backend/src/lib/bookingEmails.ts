/**
 * Emails sent when a booking is paid for: a confirmation to the player (when we have their email) and an alert
 * to the venue's admins. Never blocks or fails the payment: everything here is best-effort.
 *
 *   BOOKING_ALERTS=off   stop the per-booking email to venue admins (players still get their confirmation).
 */
import { basePrisma } from '../config/database.js';
import { appLink, sendEmailQuietly } from './email.js';
import { bookingConfirmedMessage, newBookingAlertMessage, type BookingSummary } from './emailTemplates.js';

export async function sendBookingEmails(sessionId: string): Promise<void> {
  const s = await basePrisma.session.findUnique({
    where: { id: sessionId },
    include: {
      activity: { select: { name: true } },
      unit: { select: { name: true } },
      reservation: { select: { customerEmail: true } },
      customer: { select: { email: true } },
      tenant: { select: { id: true, name: true, slug: true, timezone: true } },
    },
  });
  if (!s || !s.tenant) return;

  const held = s.status === 'scheduled';
  const summary: BookingSummary = {
    venueName: s.tenant.name,
    customerName: s.customerName,
    activityName: s.activity?.name ?? 'Booking',
    unitName: s.unit?.name ?? null,
    durationMinutes: s.durationMinutes ?? s.duration ?? null,
    amount: s.amount ?? s.baseAmount ?? null,
    startTime: held ? null : s.actualStartTime ?? s.startTime,
    checkInBy: held ? s.startTime : null,
    timezone: s.tenant.timezone || 'Asia/Kolkata',
    url: appLink('/my-bookings', { v: s.tenant.slug }),
  };

  const playerEmail = s.reservation?.customerEmail ?? s.customer?.email ?? null;
  if (playerEmail) sendEmailQuietly(bookingConfirmedMessage(playerEmail, summary));

  if ((process.env.BOOKING_ALERTS || 'on').toLowerCase() === 'off') return;
  const admins = await basePrisma.membership.findMany({
    where: { tenantId: s.tenant.id, role: 'admin', user: { email: { not: null }, emailVerifiedAt: { not: null } } },
    select: { user: { select: { email: true } } },
  });
  const to = admins.map((a) => a.user.email!).filter(Boolean);
  if (to.length) {
    sendEmailQuietly(
      newBookingAlertMessage(to, {
        ...summary,
        customerPhone: s.customerPhone,
        remote: held,
        adminUrl: appLink('/admin/sessions'),
      })
    );
  }
}

/** Fire-and-forget wrapper for controllers. */
export function bookingPaid(sessionId: string) {
  sendBookingEmails(sessionId).catch((error) => console.error('✉️  Booking emails failed:', error?.message ?? error));
}
