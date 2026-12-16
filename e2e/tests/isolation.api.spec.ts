import { test, expect, type APIRequestContext } from '@playwright/test';
import { API, bearer, staffToken, testPhone, activityWithFreeUnit, endSessionAsStaff } from './helpers';

/**
 * Cross-tenant isolation (docs/architecture/MULTI_TENANCY.md §8).
 * Needs the CI fixture tenant "e2e-other" (SEED_ISOLATION_FIXTURE=true, DEFAULT_TENANT_SLUG=a3-house):
 * staff "other-staff"/"other123", verified domain other.e2e.test, an activity, an active session and a food order.
 *
 * The fixture checks always run. The isolation checks run with E2E_TENANCY_ENFORCED=true, which CI sets: enforcement
 * (Phase 1 step 6, TENANCY_MODE=enforce) is the backend default. Leave it unset only against a stack running
 * TENANCY_MODE=log or off.
 */
const OTHER_ORIGIN = 'http://other.e2e.test';
const enforced = process.env.E2E_TENANCY_ENFORCED === 'true';

async function otherStaffToken(request: APIRequestContext) {
  const res = await request.post(`${API}/auth/login`, { data: { username: 'other-staff', password: 'other123' } });
  expect(res.status(), 'fixture staff login (SEED_ISOLATION_FIXTURE=true?)').toBe(200);
  return (await res.json()).token as string;
}

const ids = (rows: any) => (Array.isArray(rows) ? rows : rows?.items ?? rows?.data ?? []).map((r: any) => r.id);

test.describe.serial('Cross-tenant isolation', () => {
  let a: string;
  let b: string;
  let aSessionId: string | undefined;
  let aReservationId: string;
  let aReservationToken: string;

  test.beforeAll(async ({ request }) => {
    a = await staffToken(request);
    b = await otherStaffToken(request);
  });

  test.afterAll(async ({ request }) => {
    await endSessionAsStaff(request, a, aSessionId);
  });

  test('fixture: tenant B has its own activity, visible on its own domain', async ({ request }) => {
    const res = await request.get(`${API}/activities`, { headers: { Origin: OTHER_ORIGIN } });
    expect(res.ok()).toBeTruthy();
    const names = (await res.json()).map((x: any) => x.name);
    expect(names).toContain('Other Arcade');
  });

  test('setup: tenant A has a running session', async ({ request }) => {
    const { activity, unit, duration } = await activityWithFreeUnit(request);
    const r = await request.post(`${API}/reservations`, {
      data: {
        activityId: activity.id, unitId: unit.id, duration, startTime: new Date().toISOString(),
        customerName: 'Iso A', customerPhone: testPhone(),
      },
    });
    expect(r.status(), await r.text()).toBe(201);
    const reservation = await r.json();
    aReservationId = reservation.id;
    aReservationToken = reservation.accessToken;
    await request.post(`${API}/payments/offline`, {
      headers: { 'X-Guest-Tokens': reservation.accessToken }, data: { type: 'reservation', entityId: aReservationId },
    });
    const approve = await request.post(`${API}/queue/approve`, {
      headers: bearer(a), data: { reservationId: aReservationId, unitId: unit.id },
    });
    expect(approve.status(), await approve.text()).toBe(200);
    aSessionId = (await approve.json()).sessionId;
  });

  test.describe('enforced', () => {
    test.skip(!enforced, 'Isolation is enforced in Phase 1 step 6 (set E2E_TENANCY_ENFORCED=true)');

    test('B staff lists never contain A data', async ({ request }) => {
      for (const path of ['/sessions', '/sessions/history', '/queue/approvals', '/orders']) {
        const res = await request.get(`${API}${path}`, { headers: bearer(b) });
        expect(res.status(), path).toBe(200);
        const list = ids(await res.json());
        expect(list, `${path} leaks A's session`).not.toContain(aSessionId);
      }
    });

    test('A staff lists never contain B data', async ({ request }) => {
      const sessions = await (await request.get(`${API}/sessions`, { headers: bearer(a) })).json();
      const names = (Array.isArray(sessions) ? sessions : sessions.items ?? []).map((s: any) => s.customerName);
      expect(names).not.toContain('Other Guest');
      const orders = await (await request.get(`${API}/orders`, { headers: bearer(a) })).json();
      const diners = (Array.isArray(orders) ? orders : orders.items ?? orders.orders ?? []).map((o: any) => o.customerName);
      expect(diners).not.toContain('Other Diner');
    });

    test('B staff cannot read or act on A records by id', async ({ request }) => {
      expect((await request.get(`${API}/sessions/${aSessionId}`, { headers: bearer(b) })).status()).toBe(404);
      expect((await request.post(`${API}/sessions/${aSessionId}/end`, { headers: bearer(b) })).status()).toBe(404);
      expect((await request.post(`${API}/sessions/${aSessionId}/extend`, {
        headers: bearer(b), data: { additionalMinutes: 30 },
      })).status()).toBe(404);
      expect((await request.get(`${API}/reservations/${aReservationId}`, { headers: { Origin: OTHER_ORIGIN } })).status()).toBe(404);
      expect((await request.get(`${API}/sessions/${aSessionId}`, { headers: { Origin: OTHER_ORIGIN } })).status()).toBe(404);
    });

    test('the player who booked at A can still open it from B\'s page (with their booking token)', async ({ request }) => {
      const headers = { Origin: OTHER_ORIGIN, 'X-Guest-Tokens': aReservationToken };
      const res = await request.get(`${API}/reservations/${aReservationId}`, { headers });
      expect(res.status(), await res.text()).toBe(200);
      expect((await res.json()).sessionId).toBe(aSessionId);
      expect((await request.get(`${API}/sessions/${aSessionId}`, { headers })).status()).toBe(200);
    });

    test('X-Tenant cannot switch B staff into tenant A', async ({ request }) => {
      const activities = await (await request.get(`${API}/activities`)).json();
      const aTenantProbe = activities[0]?.id;
      const res = await request.get(`${API}/sessions/${aSessionId}`, {
        headers: { ...bearer(b), 'X-Tenant': aTenantProbe ?? 'x' },
      });
      expect(res.status()).toBe(404);
    });

    test('guests on B\'s domain see only B\'s catalogue', async ({ request }) => {
      const activities = await (await request.get(`${API}/activities`, { headers: { Origin: OTHER_ORIGIN } })).json();
      expect(activities.map((x: any) => x.name)).toEqual(['Other Arcade']);
      const menu = await (await request.get(`${API}/orders/menu`, { headers: { Origin: OTHER_ORIGIN } })).json();
      expect((menu.items ?? menu).map((m: any) => m.name)).toEqual(['Other Fries']);
    });

    test('revenue and inventory are per tenant', async ({ request }) => {
      const items = await (await request.get(`${API}/inventory/items`, { headers: bearer(b) })).json();
      expect(ids(items)).toHaveLength(0);
      const revenue = await request.get(`${API}/revenue`, { headers: bearer(b) });
      expect(revenue.status()).toBe(200);
    });
  });
});
