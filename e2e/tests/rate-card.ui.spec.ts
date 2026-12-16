import { test, expect } from '@playwright/test';
import { API, E2E_VENUE, adminLogin, bearer, testPhone } from './helpers';

/**
 * Rate card in the browser: an admin adds a player price in Stations & pricing; a player picks the player count,
 * sees the server's price and pays exactly that. Puts the activity back afterwards.
 */
test.describe.serial('Rate card (browser)', () => {
  let login: { token: string; user: any; venue: any };
  let activity: any;

  test.beforeAll(async ({ request }) => {
    login = await adminLogin(request);
    const all = await (await request.get(`${API}/activities`)).json();
    activity = all.find((a: any) => a.pricingType === 'per-hour' && a.units.some((u: any) => u.status === 'available'));
    expect(activity, 'a per-hour activity with a free station').toBeTruthy();
  });

  test.afterAll(async ({ request }) => {
    await request.put(`${API}/activities/${activity.id}`, {
      headers: bearer(login.token), data: { playerRates: activity.playerRates.filter((r: any) => r.players > 1) },
    });
  });

  test('admin adds a 4-player price in Stations & pricing', async ({ page, request }) => {
    await page.goto('/admin/login');
    await page.evaluate((l) => {
      localStorage.setItem('authToken', l.token);
      localStorage.setItem('joyrack.staffVenue', JSON.stringify({ id: l.venue.id, name: l.venue.name, slug: l.venue.slug }));
    }, login);
    await page.goto('/admin/services');
    // Activity cards are listed by name, each with one "Edit" button.
    const all = await (await request.get(`${API}/activities`)).json();
    const index = all.findIndex((a: any) => a.id === activity.id);
    await page.getByRole('button', { name: 'Edit', exact: true }).nth(index).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Price by number of players')).toBeVisible();
    await dialog.getByRole('button', { name: 'Add' }).first().click();
    await dialog.getByLabel('Players', { exact: true }).last().fill('4');
    await dialog.getByLabel('Price', { exact: true }).last().fill('499');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog).toBeHidden();

    const saved = await (await request.get(`${API}/activities/${activity.id}`)).json();
    expect(saved.playerRates).toContainEqual({ players: 4, rate: 499 });
  });

  test('player picks 4 players and pays exactly the quoted price', async ({ page, request }) => {
    await page.goto(`/book?activity=${activity.id}&v=${E2E_VENUE}`);
    await page.getByRole('radio', { name: /^4 players/ }).click();
    await page.getByRole('radio', { name: /^1 hr/ }).click();
    const free = (await (await request.get(`${API}/activities/${activity.id}`)).json()).units.find((u: any) => u.status === 'available');
    await page.getByRole('radio', { name: new RegExp(`^${free.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`) }).click().catch(() => {});

    const [quoted] = (await (await request.get(`${API}/activities/${activity.id}/quote?minutes=60&players=4&unitId=${free.id}`)).json()).quotes;
    const total = `₹${quoted.amount.toLocaleString('en-IN')}`;
    await expect(page.getByText(total).first()).toBeVisible();

    await page.locator('#name').fill('E2E Rate Card Browser');
    await page.locator('#phone').fill(testPhone());
    await page.getByRole('button', { name: /continue to payment/i }).first().click();
    await expect(page).toHaveURL(/\/payment/);
    await expect(page.getByText(total).first()).toBeVisible();
  });
});
