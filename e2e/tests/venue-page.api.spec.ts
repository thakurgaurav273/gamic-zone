import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { API, adminLogin, bearer, staffToken } from './helpers';

/**
 * Public venue page: profile fields, photos, and activity setup/games.
 * Edits the seeded admin's venue and puts back what was there before (photos added here are removed).
 */
const fixture = (name: string) => fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', name));
const OTHER_ORIGIN = 'http://other.e2e.test';
const week = (open: string, close: string) => Array.from({ length: 7 }, () => ({ closed: false, open, close }));

test.describe.serial('Venue page (API)', () => {
  let admin: string;
  let before: any;
  const added: string[] = [];

  test.beforeAll(async ({ request }) => {
    admin = (await adminLogin(request)).token;
    before = await (await request.get(`${API}/venue`, { headers: bearer(admin) })).json();
  });

  test.afterAll(async ({ request }) => {
    for (const id of added) await request.delete(`${API}/venue/photos/${id}`, { headers: bearer(admin) });
    const { about, phone, whatsapp, email, mapUrl, instagram, hours, amenities, rules, faq } = before;
    await request.patch(`${API}/venue`, {
      headers: bearer(admin),
      data: { about, phone, whatsapp, email, mapUrl, instagram, hours, amenities, rules, faq },
    });
  });

  test('an admin fills in the page; players get it from GET /venue', async ({ request }) => {
    const res = await request.patch(`${API}/venue`, {
      headers: bearer(admin),
      data: {
        about: 'E2E lounge', phone: '98765 43210', whatsapp: '98765 43210', instagram: '@e2e.lounge',
        mapUrl: 'maps.app.goo.gl/e2e', hours: week('11:00', '02:00'), amenities: ['AC', 'ac', 'Parking'],
        rules: 'No smoking\n\nAge 12+', faq: [{ q: 'Parking?', a: 'Free.' }],
      },
    });
    expect(res.status(), await res.text()).toBe(200);
    const venue = await (await request.get(`${API}/venue`, { headers: bearer(admin) })).json();
    expect(venue).toMatchObject({
      about: 'E2E lounge', phone: '9876543210', whatsapp: '919876543210', instagram: 'e2e.lounge',
      mapUrl: 'https://maps.app.goo.gl/e2e', amenities: ['AC', 'Parking'], rules: ['No smoking', 'Age 12+'],
      faq: [{ q: 'Parking?', a: 'Free.' }],
    });
    expect(venue.hours[4]).toEqual({ closed: false, open: '11:00', close: '02:00' });
  });

  test('bad input is refused with the field to fix', async ({ request }) => {
    const res = await request.patch(`${API}/venue`, { headers: bearer(admin), data: { mapUrl: 'javascript:alert(1)' } });
    expect(res.status()).toBe(400);
    expect((await res.json()).field).toBe('mapUrl');
    expect((await request.patch(`${API}/venue`, { headers: bearer(admin), data: { hours: [{ closed: true }] } })).status()).toBe(400);
  });

  test('only admins edit the page', async ({ request }) => {
    expect((await request.patch(`${API}/venue`, { data: { about: 'x' } })).status()).toBe(401);
    const staff = await staffToken(request);
    expect((await request.patch(`${API}/venue`, { headers: bearer(staff), data: { about: 'x' } })).status()).toBe(403);
    expect((await request.post(`${API}/venue/photos`, {
      headers: bearer(staff), multipart: { photo: { name: 'a.jpg', mimeType: 'image/jpeg', buffer: fixture('venue.jpg') } },
    })).status()).toBe(403);
  });

  test('photos: upload, serve with long caching, reorder, refuse non-images', async ({ request }) => {
    for (const name of ['venue.jpg', 'venue.png']) {
      const res = await request.post(`${API}/venue/photos`, {
        headers: bearer(admin), multipart: { photo: { name, mimeType: 'image/jpeg', buffer: fixture(name) } },
      });
      expect(res.status(), await res.text()).toBe(201);
      added.push((await res.json()).id);
    }
    const [jpg, png] = added;

    const img = await request.get(`${API}/venue/photos/${png}`);
    expect(img.status()).toBe(200);
    expect(img.headers()['content-type']).toBe('image/png'); // from the bytes, not the claimed type
    expect(img.headers()['cache-control']).toContain('immutable');
    expect(Buffer.compare(await img.body(), fixture('venue.png'))).toBe(0);

    const svg = await request.post(`${API}/venue/photos`, {
      headers: bearer(admin),
      multipart: { photo: { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>') } },
    });
    expect(svg.status()).toBe(415);

    const all = (await (await request.get(`${API}/venue`, { headers: bearer(admin) })).json()).photos.map((p: any) => p.id);
    const order = [png, jpg, ...all.filter((id: string) => id !== png && id !== jpg)];
    const reordered = await request.patch(`${API}/venue/photos/order`, { headers: bearer(admin), data: { ids: order } });
    expect(reordered.status(), await reordered.text()).toBe(200);
    expect((await reordered.json()).photos.map((p: any) => p.id)).toEqual(order);
  });

  test("another venue's staff can't touch these photos, and its players don't see this profile", async ({ request }) => {
    const login = await request.post(`${API}/auth/login`, { data: { username: 'other-staff', password: 'other123' } });
    test.skip(login.status() !== 200, 'needs the isolation fixture (SEED_ISOLATION_FIXTURE=true)');
    const other = (await login.json()).token;
    expect((await request.delete(`${API}/venue/photos/${added[0]}`, { headers: bearer(other) })).status()).toBe(403);
    const otherVenue = await (await request.get(`${API}/venue`, { headers: { Origin: OTHER_ORIGIN } })).json();
    expect(otherVenue.about).not.toBe('E2E lounge');
    expect(otherVenue.photos.map((p: any) => p.id)).not.toContain(added[0]);
  });

  test('activities carry setup details and games', async ({ request }) => {
    const [activity] = await (await request.get(`${API}/activities`)).json();
    const res = await request.put(`${API}/activities/${activity.id}`, {
      headers: bearer(admin), data: { features: ['RTX 4060', 'RTX 4060'], games: ['Valorant', ' GTA V '] },
    });
    expect(res.status(), await res.text()).toBe(200);
    const after = await (await request.get(`${API}/activities/${activity.id}`)).json();
    expect(after.features).toEqual(['RTX 4060']);
    expect(after.games).toEqual(['Valorant', 'GTA V']);
    await request.put(`${API}/activities/${activity.id}`, {
      headers: bearer(admin), data: { features: activity.features ?? [], games: activity.games ?? [] },
    });
  });
});
