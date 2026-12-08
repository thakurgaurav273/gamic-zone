# End-to-end tests — QR customer journey

Playwright tests that drive a **running** stack. They don't start one.

```bash
docker compose up --build            # from the repo root; seeds admin/staff/chef + sample data
cd e2e
npm install
npm run install:browsers             # once: downloads Chromium
npm test                             # api + browser specs
npm run test:api                     # API only (fast, no browser)
```

| Variable | Default |
|---|---|
| `E2E_WEB_URL` | `http://localhost:8081` |
| `E2E_API_URL` | `http://localhost:3001/api` |
| `E2E_STAFF_USER` / `E2E_STAFF_PASSWORD` | `staff` / `staff123` (seed) |

**What's covered:** QR scan → book a station → cash → staff approval → session on the right station with the
scanned table → guest pause/resume with their token (strangers get 403) → end frees the station and completes the
booking; QR food order → cash; access rules (staff-only approve/extend/revenue/phone lookups, admin-only
registration, forged payment signature rejected).

**Not covered:** online (Razorpay) payment, websockets, admin UI, kitchen flow.

**Side effects:** creates real bookings/orders tagged `branch=e2e` and ends every session it starts. Needs one free
station. Never run it against production. Public writes are rate-limited to 30/min per IP, so don't loop it.

CI runs this suite in the `e2e` job of `.github/workflows/ci.yml` on every push to `main` and every PR.

This folder is not an npm workspace, so the app's Docker images don't install Playwright.
