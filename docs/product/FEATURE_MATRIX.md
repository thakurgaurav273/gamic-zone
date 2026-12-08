# Feature Matrix

Legend: ✅ found on the cited source · ◐ partial / limited · — not stated on the page checked (may still exist) ·
**A3 today** = current codebase (`v2-postgres`) · **Target** = planned phase.
Sources per product are in [MARKET_RESEARCH.md](MARKET_RESEARCH.md) and [COMPETITIVE_ANALYSIS.md](COMPETITIVE_ANALYSIS.md).

## 1. Competitor comparison

| Capability | iCafeCloud | ggLeap | SENET | RushBee | GameBiller | Respawna | GameClub | A3 today | Target |
|---|---|---|---|---|---|---|---|---|---|
| PC session billing | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ◐ (PC zone not run) | ◐ (as generic unit) | P3 |
| Console session control | ✅ | — | ✅ | ✅ | ✅ | — | ✅ | ✅ (manual) | P3 |
| Snooker/table/sim timing | — | — | — | — | — | — | ✅ (any booth type) | ✅ | P3 |
| Hardware lock of PC | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ (Pro) | — | — | P7 |
| Console/TV lock | ✅ | — | ✅ | — | ✅ | — | ✅ (smart plug / TV app) | — | P7 |
| Online booking | ✅ (members) | ✅ | ✅ (app) | ✅ | ✅ | ✅ (Pro) | ◐ (no online payment) | ✅ | P3 |
| Guest QR flow, no signup | — | — | — | — | — | — | ◐ (session screen) | ✅ | P2 |
| Online payment at booking | — | ✅ (Stripe) | ✅ | ✅ | ✅ (Razorpay) | ✅ (UPI) | — | ✅ (Razorpay, insecure) | P0.5 / P4 |
| Waiting queue | — | — | — | — | — | — | — | ✅ | P3 |
| Food ordering / POS | — | ✅ | ◐ | — | ✅ (snacks) | ✅ | ✅ (bar) | ✅ | P5 |
| Kitchen display | — | — | — | — | — | — | — | ✅ | P5 |
| Memberships / packs | ✅ | ✅ | — | ✅ (top-ups) | ✅ | ✅ | ✅ | — | P5 |
| Wallet / prepaid balance | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | — | — | P5 |
| Loyalty / coins | ✅ | ✅ | — | — | ✅ | ✅ | — | — | P5 |
| Tournaments / events | — | ✅ | — | ✅ | ✅ | ✅ | — | ◐ (challenge sessions) | P7 |
| Inventory / stock | — | — | — | ✅ | ✅ | — | ✅ | ✅ | P5 |
| Staff shifts / cash totals | — | — | — | ✅ (attendance) | ◐ (staff mgmt listed) | — | ✅ | — | P4 |
| GST invoices | — | — | — | ✅ (invoices) | ✅ | ✅ | — | — | P4 |
| P&L / expenses | — | — | — | — | — | ✅ | ✅ (bar profit) | — | P4 |
| Payment reconciliation | — | — | — | ✅ (Z-reports) | — | — | ◐ | — | P4 |
| WhatsApp bills/campaigns | — | — | — | — | ✅ | ✅ | — | — | P6 |
| Automation rules engine | — | — | — | — | — | — | — | ◐ (fixed cron) | P6 |
| Multi-branch | — (not on page) | — | — | — | — | — (single café plans) | — | — | P1 |
| White-label / branding | — | ◐ (shell customisation) | — | ◐ (booking site per café, founder claim) | — | ✅ (top tier) | — | — | P2 |
| Mobile app for players | ✅ | — | ✅ | — | ✅ (Android) | — | ✅ (PWA) | ✅ (web, no install) | P2 |
| API / add-ons | — | ✅ | ✅ (API listed) | — | — | ✅ (API listed) | — | — | P8 |
| Offline-tolerant operation | — | — | — | — | — | — | — | — | P7 (agent) |
| Free tier | — | — | — | (7-day trial) | ✅ (≤5 stations) | — | (30-day trial) | n/a | P8 |

## 2. Our target feature set by phase (summary)

| Phase | Must ship | Explicitly later |
|---|---|---|
| P0.5 Stabilise | Secure payments, auth on all mutating routes, tests, CI, migrations | — |
| P1 SaaS foundation | Tenants, branches, staff memberships & permissions, tenant isolation (app + RLS), audit log | SSO |
| P2 White-label + QR | Host-based tenant resolution, branding, secure QR tokens (venue/branch/zone/station/table) | Custom domains with auto-TLS can follow P2 |
| P3 Operations | Resource engine, booking engine with exclusion constraints, pricing engine, sessions, queue, walk-ins | Dynamic pricing |
| P4 Finance | Ledger, payment attempts, reconciliation, cash drawer & shifts, expenses, GST invoices, P&L | Multi-currency |
| P5 Commerce | Customers/CRM, memberships, wallets, loyalty, menu variants/add-ons, POS, KDS, inventory deduction | Ingredient-level recipes |
| P6 Automation | Event + schedule triggers, conditions, actions, retries, run history, notifications (WhatsApp/SMS/email adapters) | Visual workflow builder |
| P7 Advanced | Hardware adapter layer, smart-plug/TV lock, Windows agent MVP, BI, AI assistant | Diskless boot |
| P8 Platform | Super admin, plans & metering, subscription billing, self-serve signup | Marketplace |
