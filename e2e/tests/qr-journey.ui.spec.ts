import { test, expect } from '@playwright/test';
import { API, E2E_BRANCH, bearer, testPhone, staffToken, activityWithFreeUnit, endSessionAsStaff } from './helpers';

/**
 * The QR journey in a real (mobile-sized) browser against the running frontend.
 * Cash path only — see the API spec for why online payment is not covered.
 */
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

    await page.goto(`/?branch=${E2E_BRANCH}&zone=z1&table=T9`);
    await page.getByText(activity.name, { exact: true }).first().click();
    await expect(page).toHaveURL(/\/book\?activity=/);

    await page.locator('#name').fill('E2E Browser Guest');
    await page.locator('#phone').fill(phone);
    await page.getByRole('button', { name: unit.name, exact: true }).click();
    await page.getByRole('button', { name: /Continue to Payment/ }).click();

    await expect(page).toHaveURL(/\/payment/);
    await page.getByRole('button', { name: /Cash Payment/ }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm Cash Payment' }).click();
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
    await page.goto(`/?branch=${E2E_BRANCH}&zone=z1&table=T9`);
    await page.goto('/menu');
    await page.getByRole('button', { name: /Add/ }).first().click();
    await page.getByRole('button', { name: 'Proceed to Checkout' }).click();
    await expect(page).toHaveURL(/\/checkout/);

    await page.locator('#name').fill('E2E Browser Diner');
    await page.locator('#phone').fill(testPhone());
    await page.getByRole('button', { name: 'Proceed to Payment' }).click();

    await page.getByRole('button', { name: /Cash Payment/ }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm Cash Payment' }).click();
    await expect(page).toHaveURL(/\/order-confirmation/, { timeout: 15_000 });
  });
});
