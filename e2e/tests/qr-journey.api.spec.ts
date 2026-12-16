import { test, expect } from '@playwright/test';
import {
  API, E2E_BRANCH, bearer, guest, testPhone, staffToken, activityWithFreeUnit, unitStatus, endSessionAsStaff,
} from './helpers';

/**
 * QR customer journey at the API level, plus the access rules from the Phase 0.5 security fixes.
 * Cash path only: Razorpay needs real test keys and a browser checkout, so online payment is not covered here.
 */
test.describe.serial('QR booking journey (API)', () => {
  const phone = testPhone();
  const qrContext = { branchId: E2E_BRANCH, zoneId: 'z1', tableId: 'T7' };
  let staff: string;
  let reservationId: string;
  let accessToken: string;
  let sessionId: string | undefined;
  let unitId: string;

  test.beforeAll(async ({ request }) => {
    staff = await staffToken(request);
  });

  test.afterAll(async ({ request }) => {
    await endSessionAsStaff(request, staff, sessionId);
  });

  test('customer books a free station from a QR code', async ({ request }) => {
    const { activity, unit, duration } = await activityWithFreeUnit(request);
    unitId = unit.id;

    const res = await request.post(`${API}/reservations`, {
      data: {
        activityId: activity.id, unitId, duration, startTime: new Date().toISOString(),
        customerName: 'E2E Guest', customerPhone: phone, qrContext,
      },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.status).toBe('pending_payment');
    expect(body.amount).toBeGreaterThan(0);
    expect(body.accessToken, 'guest access token returned once').toMatch(/^[A-Za-z0-9_-]{32,128}$/);
    reservationId = body.id;
    accessToken = body.accessToken;
  });

  test('the same station cannot be booked twice for the same time', async ({ request }) => {
    const activities = await (await request.get(`${API}/activities`)).json();
    const owner = activities.find((a: any) => a.units.some((u: any) => u.id === unitId));
    const res = await request.post(`${API}/reservations`, {
      data: {
        activityId: owner.id, unitId, duration: owner?.minimumDuration || owner?.duration || 60,
        startTime: new Date().toISOString(), customerName: 'E2E Rival', customerPhone: testPhone(), qrContext,
      },
    });
    expect(res.status(), await res.text()).toBeGreaterThanOrEqual(400);
  });

  test('only the booking guest can choose cash for it', async ({ request }) => {
    const res = await request.post(`${API}/payments/offline`, { data: { type: 'reservation', entityId: reservationId } });
    expect(res.status()).toBe(403);
    const unknown = await request.post(`${API}/payments/offline`, {
      headers: guest(accessToken), data: { type: 'reservation', entityId: '00000000-0000-4000-8000-000000000000' },
    });
    expect(unknown.status()).toBe(404);
  });

  test('customer chooses cash; booking waits for staff approval', async ({ request }) => {
    const res = await request.post(`${API}/payments/offline`, {
      headers: guest(accessToken), data: { type: 'reservation', entityId: reservationId },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).requiresApproval).toBe(true);

    const reservation = await (await request.get(`${API}/reservations/${reservationId}`)).json();
    expect(reservation.status).toBe('pending_approval');
  });

  test('customers cannot approve their own cash payment', async ({ request }) => {
    const res = await request.post(`${API}/queue/approve`, { data: { reservationId } });
    expect(res.status()).toBe(401);
  });

  test('staff approves; the session starts on the booked station with the QR table', async ({ request }) => {
    const approvals = await (await request.get(`${API}/queue/approvals`, { headers: bearer(staff) })).json();
    const pending = approvals.find((r: any) => r.id === reservationId);
    expect(pending, 'booking is in the staff approvals list').toBeTruthy();
    expect(pending.qrContext?.tableId).toBe('T7');

    const res = await request.post(`${API}/queue/approve`, { headers: bearer(staff), data: { reservationId, unitId } });
    expect(res.status(), await res.text()).toBe(200);
    sessionId = (await res.json()).sessionId;
    expect(sessionId).toBeTruthy();

    const session = await (await request.get(`${API}/sessions/${sessionId}`)).json();
    expect(session.status).toBe('active');
    expect(session.unitId).toBe(unitId);
    expect(session.customerPhone).toBe(phone);
    expect(session.qrContext?.tableId).toBe('T7');
    expect(await unitStatus(request, unitId)).not.toBe('available');
  });

  test('strangers cannot control the session; the booking guest can', async ({ request }) => {
    const anonymous = await request.post(`${API}/sessions/${sessionId}/pause`);
    expect(anonymous.status()).toBe(403);

    const wrongToken = await request.post(`${API}/sessions/${sessionId}/pause`, {
      headers: guest('x'.repeat(43)),
    });
    expect(wrongToken.status()).toBe(403);

    const pause = await request.post(`${API}/sessions/${sessionId}/pause`, { headers: guest(accessToken) });
    expect(pause.status(), await pause.text()).toBe(200);
    expect((await (await request.get(`${API}/sessions/${sessionId}`)).json()).status).toBe('paused');

    const resume = await request.post(`${API}/sessions/${sessionId}/resume`, { headers: guest(accessToken) });
    expect(resume.status(), await resume.text()).toBe(200);
  });

  test('customer extensions are staff-only', async ({ request }) => {
    const res = await request.post(`${API}/sessions/${sessionId}/extend`, {
      headers: guest(accessToken), data: { additionalMinutes: 30 },
    });
    expect(res.status()).toBe(401);
  });

  test('ending the session frees the station and completes the booking', async ({ request }) => {
    const res = await request.post(`${API}/sessions/${sessionId}/end`, { headers: guest(accessToken) });
    expect(res.status(), await res.text()).toBe(200);

    expect((await (await request.get(`${API}/sessions/${sessionId}`)).json()).status).toBe('ended');
    expect(await unitStatus(request, unitId)).toBe('available');
    expect((await (await request.get(`${API}/reservations/${reservationId}`)).json()).status).toBe('completed');
  });
});

test.describe.serial('QR food order journey (API)', () => {
  const phone = testPhone();
  let orderId: string;
  let accessToken: string;

  test('customer orders food from the table and chooses cash', async ({ request }) => {
    const menu = await (await request.get(`${API}/orders/menu?available=true`)).json();
    const item = (Array.isArray(menu) ? menu : menu.items ?? []).find((m: any) => m.available !== false && m.category !== 'other-snacks');
    expect(item, 'seeded menu has an available item').toBeTruthy();

    const res = await request.post(`${API}/orders`, {
      data: {
        items: [{ menuItemId: item.id, quantity: 2 }],
        customerName: 'E2E Diner', customerPhone: phone,
        qrContext: { branchId: E2E_BRANCH, tableId: 'T7' },
      },
    });
    expect(res.status(), await res.text()).toBe(201);
    const order = await res.json();
    expect(order.totalAmount).toBe(item.price * 2);
    expect(order.accessToken).toBeTruthy();
    orderId = order.id;
    accessToken = order.accessToken;

    const anonymous = await request.post(`${API}/payments/offline`, { data: { type: 'order', entityId: orderId } });
    expect(anonymous.status()).toBe(403);

    const cash = await request.post(`${API}/payments/offline`, {
      headers: guest(accessToken), data: { type: 'order', entityId: orderId },
    });
    expect(cash.status()).toBe(200);
    expect((await (await request.get(`${API}/orders/${orderId}`)).json()).paymentStatus).toBe('offline');
  });

  test('a paid-state order cannot be downgraded again', async ({ request }) => {
    const again = await request.post(`${API}/payments/offline`, {
      headers: guest(accessToken), data: { type: 'order', entityId: orderId },
    });
    expect(again.status()).toBe(400);
  });

  test('order lookups by phone are staff-only', async ({ request }) => {
    expect((await request.get(`${API}/orders/phone/${phone}`, { headers: guest(accessToken) })).status()).toBe(401);
    const staff = await staffToken(request);
    const res = await request.get(`${API}/orders/phone/${phone}`, { headers: bearer(staff) });
    expect(res.status()).toBe(200);
  });
});

test.describe('Access rules (API)', () => {
  test('adding team members needs an admin', async ({ request }) => {
    // Accounts are added by invite (POST /auth/invites); the old open /auth/register route no longer exists.
    const invite = { email: 'e2e-intruder@example.com', role: 'admin' };
    expect((await request.post(`${API}/auth/invites`, { data: invite })).status()).toBe(401);
    const staff = await staffToken(request); // seeded "staff" login has the staff role, not admin
    expect((await request.post(`${API}/auth/invites`, { headers: bearer(staff), data: invite })).status()).toBe(403);
  });

  test('a forged Razorpay signature is rejected', async ({ request }) => {
    const res = await request.post(`${API}/payments/verify`, {
      data: {
        type: 'order', entityId: '00000000-0000-0000-0000-000000000000',
        razorpay_order_id: 'order_fake', razorpay_payment_id: 'pay_fake', razorpay_signature: 'deadbeef',
      },
    });
    expect(res.status()).toBeGreaterThanOrEqual(400);
    expect(res.status()).toBeLessThan(500);
  });

  test('revenue is staff-only', async ({ request }) => {
    expect((await request.get(`${API}/revenue`)).status()).toBe(401);
  });
});
