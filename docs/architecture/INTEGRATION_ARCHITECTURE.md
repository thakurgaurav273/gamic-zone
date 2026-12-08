# Integration Architecture

Status: **proposed**. Principle: every external system sits behind an adapter interface; the core never imports
a vendor SDK directly. Integrations are configured per tenant and **never reported as working without a live test**.

## 1. Adapter pattern

```ts
interface PaymentProvider {
  createOrder(input: { amountMinor: bigint; currency: string; receipt: string; notes: Record<string,string> }): Promise<{ providerOrderId: string }>;
  fetchPayment(providerPaymentId: string): Promise<{ status: 'captured'|'authorized'|'failed'; amountMinor: bigint; orderId: string }>;
  verifyCheckoutSignature(p: { orderId: string; paymentId: string; signature: string }): boolean;
  verifyWebhook(rawBody: Buffer, headers: Record<string,string>): { ok: boolean; eventId?: string };
  refund(paymentId: string, amountMinor: bigint, idempotencyKey: string): Promise<{ refundId: string }>;
}
```
Same shape for `MessagingProvider` (WhatsApp/SMS/email), `StorageProvider`, `HardwareAdapter`, `AccountingExport`.
Credentials are stored encrypted per tenant (envelope encryption, key in env/KMS) and never returned to clients.

## 2. Payments

| Provider | Status | Notes |
|---|---|---|
| Razorpay (tenant's own account) | Exists (insecure) → rebuild in P0.5/P4 | Server-computed amounts, payment attempts, raw-body webhook verification, re-fetch payment before confirming |
| Cash / UPI-at-counter | Exists as "offline" | Becomes a staff-recorded payment with shift attribution |
| Razorpay Route / platform fees | Later | Only if we take a platform cut |
| Stripe | Later (international) | Same interface |

Credentials required: each tenant's Razorpay key id/secret + webhook secret (test mode for development).

## 3. Messaging

WhatsApp Business (via an official BSP or Meta Cloud API), SMS (DLT-registered templates are mandatory in India —
needs sender id/template registration per tenant or platform), email (SES/Postmark/Resend). Consent and opt-out
stored per customer per channel; templates versioned. **All require accounts/credentials not available today.**

## 4. Hardware and devices — feasibility

| Capability | Feasibility | How |
|---|---|---|
| PC lock/unlock, session sync, remote restart/shutdown, game detection, heartbeat | **Needs a local Windows agent** (service + lock-screen shell) | Agent connects outbound over WSS to the API with a device credential; commands allow-listed; offline grace mode |
| Wake-on-LAN | Needs an agent or a small always-on device on the same LAN (WoL packets don't cross the internet) | Agent on any branch PC/mini-PC |
| Diskless boot / game updates | Specialist products (CCBoot, ggRock) | Integrate/partner, don't build |
| Console (PS5/Xbox) session control | **No public third-party control API known to us (assumption — verify)** | Control power/display instead: smart plug (e.g. Shelly local HTTP API) or an Android/Google TV app — the approach GameClub documents ([gameclub.work](https://gameclub.work/)) |
| TV/display lock | Feasible on Android TV via a companion app; HDMI-CEC limited | Adapter: `android_tv` |
| Snooker table lights | Smart relay/plug per table | Adapter: `smart_relay` |
| VR headsets | Vendor MDM (e.g. Meta Quest for Business / ArborXR) — account required | Later |
| Device health/offline detection | Heartbeat from agent or plug | Alert via automation engine |

**Manual mode always exists**: every resource works with staff-driven start/stop; hardware only automates it.
Hardware adapters are optional per resource (`hardware_binding`), and a failed command falls back to an operator task.

## 5. Accounting & exports

CSV/Excel exports (exists for revenue/inventory) → GST-ready invoice exports and Tally/Zoho Books export formats (later).

## 6. Webhooks (outbound, later)

Tenants can subscribe to events (booking.confirmed, order.placed…) with signed payloads and retry — built on the same outbox.
