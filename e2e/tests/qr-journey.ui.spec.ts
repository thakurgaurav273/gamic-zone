import { test, expect, type Page } from '@playwright/test';
import { API, E2E_BRANCH, E2E_VENUE, bearer, testPhone, staffToken, activityWithFreeUnit, endSessionAsStaff } from './helpers';

/**
 * The QR journey in a real (mobile-sized) browser against the running frontend.
 * Cash path only — see the API spec for why online payment is not covered.
 */
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Payment screen (bookings and food): choose "Pay at the counter", then confirm. */
async function payAtCounter(page: Page) {
  await expect(page.getByRole('heading', { name: 'Payment' })).toBeVisible();
  await page.getByRole('radio', { name: /^Pay at the counter/ }).click();
  await page.getByRole('button', { name: /pay at the counter/i }).click();
}

test.describe.serial('QR customer journey (browser)', () => {
  let staff: string;
  let sessionId: string | undefined;

  test.beforeAll(async ({ request }) => {
    staff = await staffToken(request);
  });

  test.afterAll(async ({ request }) => {
    await endSessionAsStaff(request, staff, sessionId);
  });

  test('scan → book → pay cash → staff approves → session starts', async ({ page, request }) => {
    const { activity, unit } = await activityWithFreeUnit(request);
    const phone = testPhone();

    await page.goto(`/?v=${E2E_VENUE}&branch=${E2E_BRANCH}&zone=z1&table=T9`);
    await page.getByText(activity.name, { exact: true }).first().click();
    await expect(page).toHaveURL(/\/book\?activity=/);

    await page.locator('#name').fill('E2E Browser Guest');
    await page.locator('#phone').fill(phone);
    // Stations are radios named "<station> Free" / "<station> In use".
    await page.getByRole('radio', { name: new RegExp(`^${escapeRegExp(unit.name)}\\b`) }).click();
    await page.getByRole('button', { name: /continue to payment/i }).click();

    await expect(page).toHaveURL(/\/payment/);
    await payAtCounter(page);
    await expect(page).toHaveURL(/\/my-bookings/, { timeout: 15_000 });

    // The browser kept the guest token it needs to control this booking later.
    const tokens = await page.evaluate(() => JSON.parse(localStorage.getItem('a3_guest_tokens') || '[]'));
    expect(tokens.length).toBeGreaterThan(0);

    // Staff side: the booking appears for approval with the scanned table.
    const approvals = await (await request.get(`${API}/queue/approvals`, { headers: bearer(staff) })).json();
    const pending = approvals.find((r: any) => r.customerPhone === phone);
    expect(pending, 'booking waiting for approval').toBeTruthy();
    expect(pending.qrContext?.tableId).toBe('T9');

    const approve = await request.post(`${API}/queue/approve`, {
      headers: bearer(staff), data: { reservationId: pending.id, unitId: unit.id },
    });
    expect(approve.status(), await approve.text()).toBe(200);
    sessionId = (await approve.json()).sessionId;
    expect((await (await request.get(`${API}/sessions/${sessionId}`)).json()).status).toBe('active');
  });

  test('table → menu → checkout → pay cash → order confirmed', async ({ page }) => {
    await page.goto(`/?v=${E2E_VENUE}&branch=${E2E_BRANCH}&zone=z1&table=T9`);
    await page.goto('/menu');
    await page.getByRole('button', { name: /^Add / }).first().click();
    await page.getByRole('button', { name: /View order/ }).click();
    await expect(page).toHaveURL(/\/checkout/);

    await page.getByRole('textbox', { name: 'Name' }).fill('E2E Browser Diner');
    await page.getByRole('textbox', { name: 'Phone number' }).fill(testPhone());
    await page.getByRole('button', { name: /continue to payment/i }).click();

    await payAtCounter(page);
    await expect(page).toHaveURL(/\/order-confirmation/, { timeout: 15_000 });
  });
});
