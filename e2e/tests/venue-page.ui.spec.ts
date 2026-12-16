import { test, expect } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';
import { API, E2E_VENUE, adminLogin, bearer } from './helpers';

/** An admin fills in the venue page in the staff panel; a player sees it. Puts the venue back afterwards. */
test.describe.serial('Venue page (browser)', () => {
  let login: { token: string; user: any; venue: any };
  let before: any;

  test.beforeAll(async ({ request }) => {
    login = await adminLogin(request);
    before = await (await request.get(`${API}/venue`, { headers: bearer(login.token) })).json();
  });

  test.afterAll(async ({ request }) => {
    const now = await (await request.get(`${API}/venue`, { headers: bearer(login.token) })).json();
    const keep = new Set(before.photos.map((p: any) => p.id));
    for (const p of now.photos) if (!keep.has(p.id)) await request.delete(`${API}/venue/photos/${p.id}`, { headers: bearer(login.token) });
    await request.patch(`${API}/venue`, { headers: bearer(login.token), data: { about: before.about, hours: before.hours } });
  });

  test('admin adds a photo, writes about the venue and sets hours; players see it', async ({ page }) => {
    await page.goto('/admin/login');
    await page.evaluate((l) => {
      localStorage.setItem('authToken', l.token);
      localStorage.setItem('joyrack.staffVenue', JSON.stringify({ id: l.venue.id, name: l.venue.name, slug: l.venue.slug }));
    }, login);
    await page.goto('/admin/venue-page');
    await expect(page.getByRole('heading', { name: 'Venue page' })).toBeVisible();

    const photosBefore = await page.getByRole('button', { name: /^Remove photo/ }).count();
    await page.locator('input[type="file"]').setInputFiles(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'venue.jpg'));
    await expect(page.getByRole('button', { name: /^Remove photo/ })).toHaveCount(photosBefore + 1, { timeout: 15_000 });

    await page.getByLabel('About').fill('Browser test lounge with 4 PS5 stations.');
    const showHours = page.getByRole('switch', { name: 'Show opening hours' });
    if ((await showHours.getAttribute('aria-checked')) !== 'true') await showHours.click();
    await page.getByRole('button', { name: /every day/ }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Venue page saved').first()).toBeVisible();

    await page.goto(`/venue?v=${E2E_VENUE}`);
    await expect(page.getByRole('heading', { level: 1, name: login.venue.name })).toBeVisible();
    await expect(page.getByText('Browser test lounge with 4 PS5 stations.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Opening hours' })).toBeVisible();
    await expect(page.getByRole('list', { name: /^Photos of/ }).getByRole('img').first()).toBeVisible();
    await page.getByRole('button', { name: /See what's free now/ }).click();
    await expect(page).toHaveURL(/\/$|\/\?/);
  });
});
