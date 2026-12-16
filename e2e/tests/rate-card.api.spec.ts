import { test, expect } from '@playwright/test';
import { API, adminLogin, bearer, testPhone, endSessionAsStaff } from './helpers';

/**
 * Rate card: player prices, station extra, happy hours, longer-session discounts. The quote endpoint and the booking
 * charge come from the same server function, so a booking must cost exactly what its quote said.
 * Puts the venue's settings back afterwards.
 */
const WED_2PM_IST = '2026-12-16T08:30:00Z';
const OTHER_ORIGIN = 'http://other.e2e.test';

test.describe.serial('Rate card (API)', () => {
  let admin: string;
  let activity: any;
  let unit: any;
  let before: { activity: any; unit: any; happyHours: any[] };
  const sessions: string[] = [];

  test.beforeAll(async ({ request }) => {
    admin = (await adminLogin(request)).token;
    const all = await (await request.get(`${API}/activities`)).json();
    activity = all.find((a: any) => a.pricingType === 'per-hour' && a.units.filter((u: any) => u.status === 'available').length >= 2);
    expect(activity, 'a per-hour activity with two free stations').toBeTruthy();
    unit = activity.units.filter((u: any) => u.status === 'available')[1];
    const venue = await (await request.get(`${API}/venue`, { headers: bearer(admin) })).json();
    before = { activity, unit, happyHours: venue.happyHours };
  });

  test.afterAll(async ({ request }) => {
    for (const id of sessions) await endSessionAsStaff(request, admin, id);
    await request.put(`${API}/activities/${activity.id}`, {
      headers: bearer(admin),
      data: {
        baseRate: before.activity.baseRate,
        playerRates: before.activity.playerRates.filter((r: any) => r.players > 1),
        durationDiscounts: before.activity.durationDiscounts,
      },
    });
    await request.put(`${API}/activities/units/${unit.id}`, {
      headers: bearer(admin), data: { label: before.unit.label ?? '', extraPerHour: before.unit.extraPerHour ?? '' },
    });
    await request.patch(`${API}/venue`, { headers: bearer(admin), data: { happyHours: before.happyHours } });
  });

  test('an admin sets player prices, a premium station and happy hours', async ({ request }) => {
    const a = await request.put(`${API}/activities/${activity.id}`, {
      headers: bearer(admin),
      data: { baseRate: 200, playerRates: [{ players: 4, rate: 500 }, { players: 3, rate: 450 }], durationDiscounts: [{ minMinutes: 180, percent: 10 }] },
    });
    expect(a.status(), await a.text()).toBe(200);
    const u = await request.put(`${API}/activities/units/${unit.id}`, { headers: bearer(admin), data: { label: 'Private room', extraPerHour: 300 } });
    expect(u.status(), await u.text()).toBe(200);
    const v = await request.patch(`${API}/venue`, {
      headers: bearer(admin),
      data: { happyHours: [{ label: 'Weekday afternoons', days: [0, 1, 2, 3, 4], start: '12:00', end: '16:00', percent: 30 }] },
    });
    expect(v.status(), await v.text()).toBe(200);

    const listed = (await (await request.get(`${API}/activities`)).json()).find((x: any) => x.id === activity.id);
    expect(listed.playerRates).toEqual([{ players: 1, rate: 200 }, { players: 3, rate: 450 }, { players: 4, rate: 500 }]);
    expect(listed.units.find((x: any) => x.id === unit.id)).toMatchObject({ label: 'Private room', extraPerHour: 300 });
  });

  test('bad settings are refused', async ({ request }) => {
    const dup = await request.put(`${API}/activities/${activity.id}`, { headers: bearer(admin), data: { playerRates: [{ players: 2, rate: 1 }, { players: 2, rate: 2 }] } });
    expect(dup.status()).toBe(400);
    const backwards = await request.patch(`${API}/venue`, {
      headers: bearer(admin), data: { happyHours: [{ days: [1], start: '16:00', end: '12:00', percent: 10 }] },
    });
    expect(backwards.status()).toBe(400);
    const other = await (await request.get(`${API}/activities`, { headers: { Origin: OTHER_ORIGIN } })).json();
    if (other[0] && other[0].id !== activity.id) {
      const foreign = await request.patch(`${API}/venue`, {
        headers: bearer(admin), data: { happyHours: [{ days: [1], start: '12:00', end: '16:00', percent: 10, activityIds: [other[0].id] }] },
      });
      expect(foreign.status(), "another venue's activity").toBe(400);
    }
  });

  test('quotes: players, station extra, happy hour by venue time, best single offer', async ({ request }) => {
    const q = async (params: string) => (await (await request.get(`${API}/activities/${activity.id}/quote?${params}`)).json()).quotes;
    const [hour] = await q(`minutes=60&players=4&unitId=${unit.id}&start=2026-12-16T13:30:00Z`); // Wed 19:00 IST
    expect(hour.amount).toBeGreaterThanOrEqual(800); // 500 + 300 (+ peak if the activity has one; Wednesday has none)
    expect(hour.amount).toBe(800);
    expect(hour.lines.reduce((s: number, l: any) => s + l.amount, 0)).toBe(hour.amount);

    const [happy] = await q(`minutes=60&players=3&start=${WED_2PM_IST}`);
    expect(happy.offer).toMatchObject({ kind: 'happy_hour', percent: 30 });
    expect(happy.amount).toBe(315);

    const [long] = await q(`minutes=180&players=3&start=2026-12-16T13:30:00Z`);
    expect(long.offer).toMatchObject({ kind: 'long_session', percent: 10 });
    expect(long.amount).toBe(1215);

    const refused = await request.get(`${API}/activities/${activity.id}/quote?minutes=60&players=2`);
    expect(refused.status()).toBe(400);
    expect((await refused.json()).error).toContain('1, 3, 4');
  });

  test('a booking costs exactly its quote, whatever amount the client sends', async ({ request }) => {
    const [quoted] = (await (await request.get(`${API}/activities/${activity.id}/quote?minutes=60&players=4&unitId=${unit.id}`)).json()).quotes;
    const res = await request.post(`${API}/reservations`, {
      data: {
        activityId: activity.id, unitId: unit.id, duration: 60, players: 4, amount: 1, price: 1,
        customerName: 'E2E Rate Card', customerPhone: testPhone(), startTime: new Date().toISOString(),
      },
    });
    expect(res.status(), await res.text()).toBe(201);
    const booking = await res.json();
    expect(booking.amount).toBe(quoted.amount);
    expect(booking.players).toBe(4);
    expect(booking.priceDetails.lines.map((l: any) => l.label)).toContain('Private room (+₹300/hr)');

    expect((await request.post(`${API}/reservations`, {
      data: { activityId: activity.id, unitId: activity.units[0].id, duration: 60, players: 2, customerName: 'E2E', customerPhone: testPhone() },
    })).status()).toBe(400);
  });

  test('walk-ins at the counter carry players to the session and the bill', async ({ request }) => {
    const free = (await (await request.get(`${API}/activities/${activity.id}`)).json()).units.find(
      (u: any) => u.status === 'available' && u.id !== unit.id
    );
    test.skip(!free, 'no free station left');
    const res = await request.post(`${API}/sessions`, {
      headers: bearer(admin),
      data: { activityId: activity.id, unitId: free.id, duration: 60, players: 3, customerName: 'E2E Walk-in', customerPhone: testPhone(), skipQueue: true },
    });
    expect(res.status(), await res.text()).toBe(201);
    const created = await res.json();
    sessions.push(created.id);
    const session = await (await request.get(`${API}/sessions/${created.id}`)).json();
    expect(session.players).toBe(3);
    const [quoted] = (await (await request.get(`${API}/activities/${activity.id}/quote?minutes=60&players=3&unitId=${free.id}`)).json()).quotes;
    expect(session.amount).toBe(quoted.amount);
  });
});
