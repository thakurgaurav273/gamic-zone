# Security Audit & Threat Model

Audit date: 2026-12-08 · Branch: `v2-postgres` (staged) · Method: manual code review.
No dynamic testing or exploit verification was performed; findings are from reading the code.
Severity: **Critical** = direct money loss or full account takeover · **High** = data exposure or
bypass of a business control · **Medium** = abuse or reliability · **Low** = hardening.

## 1. Findings

| # | Severity | Finding | Where | Fix |
|---|---|---|---|---|
| S1 | Critical | Payment amount comes from the client. `create-order` uses `req.body.amount` to create the Razorpay order. | `paymentController.createPaymentOrder` | Compute amount server-side from the entity; ignore client amount. |
| S2 | Critical | Payment verification is not bound to the entity. A valid signature for order X/payment Y is accepted for any `entityId`/`type` supplied; amount and status of the Razorpay payment are not checked. One ₹1 payment can confirm any booking. | `paymentController.verifyPayment` | Store `razorpayOrderId` on a `PaymentAttempt` at creation; on verify, load the attempt by order id, check it matches the entity, fetch payment from Razorpay API (amount, status `captured`/`authorized`), make it idempotent. |
| S3 | Critical | Public registration accepts `role` → anyone can create an admin. | `POST /api/auth/register` | Remove public registration; staff created by tenant admins only; platform signup creates a tenant owner. |
| S4 | Critical | Public `POST /api/reservations/:id/confirm` starts a session from `pending_payment` with any `paymentId` (including `"offline"`), skipping payment and cash approval. | `reservationController.confirmReservation` | Make internal-only (called by payment service / staff approval), require staff auth. |
| S5 | High | Public `POST /api/payments/offline` marks any session or food order as paid offline. | `paymentController.markOfflinePayment` | Customer may only *request* cash (→ pending approval); marking paid requires staff auth + audit log. |
| S6 | High | Razorpay webhook signature is computed over `JSON.stringify(req.body)` after parsing, not the raw body → valid webhooks can fail, and the check is fragile. No replay/idempotency protection by event id. | `paymentController.handleWebhook` | `express.raw()` on the webhook route, HMAC over raw bytes, timing-safe compare, dedupe by `x-razorpay-event-id`. |
| S7 | High | Customer data enumerable by phone: `GET /sessions/phone/:phone` and `GET /orders/phone/:phone` are public. Phone numbers are guessable. | `sessionRoutes`, `orderRoutes` | Require an OTP-verified or booking-token-scoped customer session. |
| S8 | High | Any visitor can control any session: public `POST /sessions/:id/end`, `/pause`, `/resume`, `/vote-winner`. Ending early re-prices the session. | `sessionRoutes` | Customer actions need a per-booking access token (issued at booking, stored in httpOnly cookie / localStorage); staff actions need staff auth. |
| S9 | High | Customer socket namespace is unauthenticated. `register_customer` subscribes any socket to any phone's private notifications; `join_session`/`join_order` join any room by id. | `websocket/server.ts` | Authenticate customer sockets with the booking access token; derive rooms server-side. |
| S10 | High | Customer sockets can emit `booking_created`, `order_created`, `payment_completed`, which the server relays verbatim to the admin namespace → staff can be shown forged payment notifications. | `websocket/server.ts` | Remove client→admin relays; only the server emits admin events. |
| S11 | Medium | JWT fallback secret `'secret'` in socket auth if `JWT_SECRET` is unset. | `websocket/server.ts` | Fail fast at startup if secrets are missing. |
| S12 | Medium | Double booking: lock key includes exact start time; overlapping windows with different starts both succeed; no DB constraint. | `reservationController.createReservation` | Postgres exclusion constraint on `(resource_id, tstzrange)` for active bookings; serializable transaction. |
| S13 | Medium | Queue position = `max(position)+1` without locking → duplicate positions under concurrency. | `queueManager.addToWaitingQueue` | Sequence per queue or `SELECT … FOR UPDATE`; or order by `createdAt` and compute position on read. |
| S14 | Medium | node-cron jobs run in every backend instance → scaled deployments double-execute session end/expiry jobs. | `jobs/sessionManager.ts` | BullMQ repeatable jobs (one execution cluster-wide) + idempotent handlers. |
| S15 | Medium | No rate limiting anywhere (`express-rate-limit` installed, unused). Login brute force, booking spam, OTP abuse later. | `server.ts` | Redis-backed rate limits per IP + per phone + per tenant. |
| S16 | Medium | Revenue data readable by any authenticated role including chef. | `revenueRoutes` | Permission `finance.read`. |
| S17 | Medium | 7-day JWT, no refresh/rotation, no revocation, stored in `localStorage` (XSS-exposed). | `authController`, frontend | Short access token + rotating refresh token in httpOnly, SameSite cookie; session table for revocation. |
| S18 | Low | `/health` reveals nothing but also checks nothing; no readiness probe. | `server.ts` | `/health/live`, `/health/ready` (DB + Redis). |
| S19 | Low | Errors return stack traces when `NODE_ENV=development` — fine locally, risky if mis-set in prod. | `errorHandler.ts` | Explicit `EXPOSE_STACK` flag, default off. |
| S20 | Low | Request bodies only partially validated (Zod on a few routes). | `middleware/validator.ts` | Zod schema on every route, reject unknown keys. |
| S21 | Low | Logs include customer names/phones (`console.log` of payment bodies). | `paymentController` | Structured logs with PII redaction. |

## 1a. Remediation status (updated 2026-12-08, Phase 0.5 batches 1–2)

Code changed, **not yet executed against a running stack**: verify with CI and the manual checks in PROGRESS.md.

| # | Status | What changed |
|---|---|---|
| S1 | Fixed | `create-order` ignores the client amount; price comes from the reservation/session/order; order id stored on the entity |
| S2 | Fixed | `verify` requires the stored Razorpay order id for that entity, timing-safe signature check, and re-fetches the payment from Razorpay (order id, status captured/authorized, exact amount); retries are idempotent |
| S3 | Fixed | `POST /auth/register` requires an authenticated admin; frontend no longer swaps the admin's token for the new user's |
| S4 | Fixed | `POST /reservations/:id/confirm` is staff-only; the payment page no longer calls it (those calls were unreachable fallbacks) |
| S5 | Partly fixed | Customers can only move a session/order from unpaid (`pending`/`failed`) to `offline` ("pay at counter"); they can no longer overwrite a paid state. A staff "cash collected" step comes with the cash drawer (Phase 4) |
| S6 | Fixed | Webhook verified over the raw body (`express.raw` on that route), timing-safe; deduped by `x-razorpay-event-id` (new unique `payment_events.providerEventId`); captured webhooks re-check order id and amount |
| S7 | Fixed (batch 2) | `GET /sessions/phone/:phone` and `GET /orders/phone/:phone` are staff-only (the frontend never used them) |
| S8 | Fixed (batch 2) | Guest access tokens: a random 256-bit token is issued when a booking/order/session is created (only its SHA-256 is stored); sessions started from a booking inherit it. End/pause/resume/vote need staff or a matching token (`X-Guest-Tokens`). Extend stays staff-only. Rows created before this change have no token → staff-only |
| S9 | Fixed (batch 2) | `register_customer` requires a token for a booking made with that phone; `join_session/order/reservation` require the entity's token. Activity rooms stay public (availability only) |
| S10 | Fixed | Customer sockets can no longer relay `booking_created`/`order_created`/`payment_completed` to staff; the server emits those after committing |
| S11 | Fixed | No `'secret'` fallback; app exits at startup without `JWT_SECRET`/`DATABASE_URL` (and with a < 32-char secret in production) |
| S12 | Partly fixed | Booking lock is per unit (not per start time) so overlapping windows serialise; units are claimed with an atomic check-and-set before any session starts (`lib/units.ts`). DB exclusion constraint still to add with the first migration |
| S13 | Open | Phase 2 (queue position derived from join time) |
| S14 | Open | Phase 1 (BullMQ) |
| S15 | Fixed (single instance) | `express-rate-limit`: 300/min per IP on `/api`, 20/15 min on login/register, 30/min on public booking/order/payment writes. In-memory store — move to Redis store before running >1 instance |
| S16 | Fixed | Revenue requires admin or staff (not chef) |
| S17–S21 | Open | Phase 1 auth/observability work |
| S22 (new) | Fixed | `POST /reservations/join-queue` accepted `paymentStatus: 'paid'` + any `paymentId` from the client, creating "paid" queue entries. The server now always records public queue joins as pay-at-counter (`pending_approval`) |
| S23 (new) | Fixed (batch 2) | `POST /reservations/exit-queue` let anyone with a booking id cancel it; now staff or the booking's token |
| S24 (new) | Fixed (batch 2) | Extending a session added time but never added its price — free extra time. Extension price is now added to the session amount; extend stays staff-only until customer self-extend has a payment step |
| — (new) | Fixed | Peak-hour pricing evaluated in the venue time zone (`BUSINESS_TIMEZONE`, default `Asia/Kolkata`) instead of server time |

## 2. Threat model (STRIDE, target SaaS)

| Asset | Threat | Control (target) |
|---|---|---|
| Tenant data isolation | Tenant A reads/writes tenant B rows (bug, IDOR, forged tenant id) | Tenant from auth/host only; Prisma tenant extension; Postgres RLS; composite FKs `(tenant_id, id)`; isolation test suite |
| Payments | Amount tampering, signature replay, duplicate webhooks, cross-entity reuse | Server-computed amounts; payment attempts bound to entity; provider API re-fetch; idempotency keys; unique provider ids |
| Bookings | Double booking, bypass of payment, QR manipulation | Exclusion constraints; state machine in one service; signed opaque QR tokens; no client-trusted resource ids |
| Sessions | Unauthorised end/extend; timer drift after restart | Booking access tokens; server-authoritative time from DB; jobs re-derive state on boot |
| Accounts | Credential stuffing, privilege escalation | Rate limits, password policy, optional TOTP 2FA, permissions checked server-side, audit log |
| Customer PII | Enumeration by phone, leaks via sockets/logs | Guest access tokens (done), OTP for cross-device history (later), redacted logs, DPDP consent records |
| Financial records | Silent edits, deletes | Append-only ledger; reversals instead of edits; DB role without UPDATE/DELETE on ledger |
| Platform | Abusive tenant, noisy neighbour | Per-tenant rate limits, usage metering, suspension |
| Webhooks/integrations | Forged callbacks | Per-provider signature verification over raw body; IP allowlists where offered |
| Hardware agent (future) | Rogue agent, command injection | Per-device credentials, mTLS or signed tokens, allow-listed commands only |

## 3. Required security tests (to build in Phase 0.5–1)

1. `create-order` ignores client amount; verify rejects an order id belonging to another entity.
2. Webhook with invalid signature → 400; same event id twice → one ledger effect.
3. Public calls to confirm/offline/end/extend without the right token → 401/403.
4. Registration cannot create elevated roles.
5. Two concurrent bookings for overlapping windows → exactly one succeeds.
6. Tenant A token cannot read/update tenant B resources via any route (parameterised over all routes).
7. Customer socket cannot join another phone's or booking's room.
8. Rate limits trigger on login and booking endpoints.

## 4. Compliance notes (India)

- **DPDP Act 2023 + DPDP Rules 2025**: the Rules were notified on 13–14 Nov 2025 with an ~18-month phased
  rollout; most data-fiduciary obligations apply from 13 May 2027
  ([PIB](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf),
  [AZB & Partners via Mondaq](https://webiis10.mondaq.com/india/data-protection/1706878/indias-digital-personal-data-protection-act-phased-rollout-and-key-compliance-milestones)).
  Implications: consent capture with purpose, notices, opt-out, breach-reporting readiness, retention limits.
  The platform is a processor for tenants and a fiduciary for its own tenant-owner data. **Needs legal review.**
- **GST**: tax rates must be configuration, not code. Public sources disagree on the rate for gaming zones:
  BUSY lists 18% for offline gaming zones after the 22 Sep 2025 rationalisation
  ([busy.in](https://busy.in/gst-rates/gaming-industry/)), while an older advance ruling (Bandai Namco, mall gaming zone)
  applied 28% as an "amusement facility" ([taxmanagementindia.com](https://taxmanagementindia.com/visitor/detail_case_laws.asp?ID=382400)).
  **Must be confirmed by a chartered accountant per tenant.**
- **Payments**: never store card data; rely on Razorpay hosted checkout (keeps PCI scope minimal).

## S25 — Cash-at-counter could be declared on someone else's booking (fixed 2026-12-08)

**Severity:** Low (staff still approve every cash booking; it could cancel a pending online checkout).
`POST /payments/offline` took any entity id without checking ownership. Now staff, or the guest holding that
booking/session/order's access token. See PROGRESS.md batch 5.

## S26 — Another venue's booking readable by id from any venue's page (fixed 2026-12-16)

**Severity:** Medium (cross-tenant read; needs the booking's random id). `followBookingVenue` ran every non-staff request
for `/reservations/:id`, `/sessions/:id` and `/orders/:id` as the booking's venue, so enforcement never answered
"not found" across venues: an anonymous caller on venue B's domain could read venue A's booking or session.
Fix: follow the booking's venue only for the holder of its guest token or a player signed in at that venue.
Covered by `test/bookingVenue.test.ts` and `e2e/tests/isolation.api.spec.ts`.
