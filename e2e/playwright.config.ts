import { defineConfig, devices } from '@playwright/test';

/**
 * These tests drive a running stack — they do not start one.
 *   docker compose up        (frontend :8081, backend :3001, seeded data)
 * Override targets with E2E_WEB_URL / E2E_API_URL, staff login with E2E_STAFF_USER / E2E_STAFF_PASSWORD.
 *
 * Tests create real bookings and orders (tagged with branch "e2e") and end every session they start.
 * Never point this at production.
 */
export default defineConfig({
  testDir: './tests',
  // Tests share the seeded stations, so run them one at a time.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.E2E_WEB_URL || 'http://localhost:8081',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'api', testMatch: /.*\.api\.spec\.ts/ },
    { name: 'ui', testMatch: /.*\.ui\.spec\.ts/, use: { ...devices['Pixel 7'] } },
  ],
});
