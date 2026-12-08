# Competitive Analysis

Research date: 2026-12-08. See [MARKET_RESEARCH.md](MARKET_RESEARCH.md) for sources and the verification legend.
"Not stated" means the feature was not found on the page checked — not that it is absent.

## 1. Competitor profiles

| Product | HQ / market | Model | Strengths | Gaps relative to our target | Price (as found) |
|---|---|---|---|---|---|
| **iCafeCloud** | Global, 3000+ clients claimed | Cloud admin + Windows client per PC | Zones with own rates, prepaid/postpaid/member billing, game updates, licence pool, console control, mobile app | PC-centric; no food/table focus stated; no multi-branch on homepage | USD 2.50/PC/mo (2.00 annual) |
| **ggLeap** (ggCircuit) | US, esports/LAN | Cloud + PC client, pairs with ggRock diskless | Booking portal, Stripe POS, coins/prizes, memberships with recurring billing, coupons, launcher auto-login, API + add-on marketplace | Esports/PC focus; no console time tracking stated | From $5/PC/mo ⚠️ |
| **SENET** (ENESTECH) | US-registered, 90+ countries claimed | Cloud + launcher + console app | Console app (PS/Xbox/Nintendo), mobile app with reservations, multi-gateway payments, game updates, 18 languages | Pricing opaque; one reviewer calls billing time-consuming | $100–225 per 50 PCs/mo ⚠️ |
| **Smartlaunch** | Denmark, 125+ countries | On-prem, Windows | Very flexible pricing (peak/off-peak, prepaid tickets), BI, diskless integration, can time-bill pool tables and escape rooms | On-premise, no mobile app (per TrustRadius) | $7–15/PC/mo ⚠️ |
| **Antamedia** | Serbia, since 1999 | Windows client/server; new Cafe & Kiosk | Mature PC lockdown, WiFi hotspot, POS, OEM branding add-on ($1200) | Legacy architecture; console support = internet blocking | Lifetime licence or per-PC/year |
| **Gizmo** | — | On-prem, Windows | POS + PC management, low price | On-prem, no mobile app (per TrustRadius) | From $0.90/seat/mo ⚠️ |
| **RushBee** | India | Multi-tenant cloud + PC shell/kiosk + discovery marketplace | India pricing, console timers, Z-reports, staff attendance, consumer discovery site | Young; booking site/wallet claims come from founder profile, not product page | ₹350/PC/mo, ₹250/console/mo |
| **GameBiller** | India (TN) | Cloud, web + Android | Free ≤5 stations, WhatsApp bills, GST, memberships, passes, tournaments, Razorpay | Early (0 reviews on Capterra); depth unknown | Free tier; paid not found |
| **Respawna** | India | Cloud | Station-count tiers, GST, UPI, WhatsApp campaigns, food POS, wallets, P&L, analytics add-on, branding on top tier | Single-café plans; pricing display inconsistent | "From ₹299/mo" ⚠️ |
| **Cuetronix** | India | Cloud POS | Lounges + turfs + snooker, unified gaming+café checkout, payroll, biometric attendance | Not gaming-specialised in PC control | Not stated |
| **Hashforgamers** | India (Mumbai) | Multi-tenant SaaS + franchise kits | White-label franchise positioning | Reported pivot to tournaments/community (Aug 2026) | Not stated |
| **GameClub** | Russia | Browser SaaS, console-first | Dead simple, $10/booth all-in, QR guest screen, shifts with cash/card totals, TV lock via smart plug | No online payment for bookings; RU market | $10/booth/mo |
| **ROLLER** | Australia/US, 2,600+ venues claimed | Cloud | Ticketing, POS, memberships, parties for attractions | Not built for timed station sessions; priced for larger venues | From $395/mo ⚠️ |
| **ArenaDesk** | Costa Rica | White-label SaaS | — | **Not a gaming product**: the ArenaDesk found is gym/academy management ([tytsoftware.com](https://www.tytsoftware.com/)) | — |

Not located during research: a gaming-venue product named "ArenaDesk"; GameBiller's paid price list.
Related product found instead: **ArenaOS** — cloud manager + on-venue "Edge" software that keeps sessions
running offline and settles on reconnect, with several branches per account ([arenaos.cloud](https://arenaos.cloud/)) ✅.

## 2. Positioning map

```
                     PC-control depth (shell, lockdown, game updates)
                                     ▲
       Antamedia  Smartlaunch  Gizmo │  iCafeCloud   ggLeap   SENET
                                     │        RushBee
  single venue ◄─────────────────────┼─────────────────────────► multi-branch / platform
                                     │   Respawna  GameBiller  Cuetronix
          GameClub                   │                       ROLLER (attractions)
                                     │
                                     ▼
              Multi-activity + food + guest (QR) experience depth
```

**The open quadrant**: multi-branch, multi-activity (consoles, tables, sims, PCs, food) with a guest-first
QR journey and an automation/finance core — with PC control as an *optional* add-on, not the foundation.

## 3. Where competitors are strong (don't compete head-on yet)

- **Deep PC lockdown, game updates, diskless boot**: decade-old products plus ggRock/CCBoot. Building a Windows
  shell is a multi-year effort; integrate or partner first.
- **Attractions ticketing at scale**: ROLLER-class products.

## 4. Where we can win

| Differentiator | Why it matters | Evidence it's open |
|---|---|---|
| Zero-friction QR guest journey (no app, no signup, pay, live timer, extend, order food) | Console/table venues have no PC shell to log into — the phone is the interface | PC products centre on PC accounts; GameClub has QR session screen but no online booking payment |
| Multi-activity engine (any resource type, any pricing model) in one checkout | Hybrid lounges mix PS5, snooker, sims, VR and food | Most products are PC-first or console-first |
| Owner-trust finance: ledger, reconciliation (online vs cash vs gateway), shift close, GST invoices, P&L | Cash leakage and disputes are the owner's fear ❓ (validate) | Only Respawna mentions P&L; nobody advertises reconciliation |
| Automation engine with visible, auditable runs | "Software that runs the venue" rather than a timer app | Competitors list alerts; none advertise a rules/workflow engine ❓ |
| True white-label per tenant (domain, brand, receipts) | Chains and franchises want their own identity | Respawna brands only on top tier; Antamedia sells OEM branding as $1200 add-on |
| India-first rails: Razorpay/UPI, WhatsApp, GST, DPDP consent | Required table stakes in India | Indian competitors have parts; global ones lack them |

## 5. Threats

- Indian competitors (RushBee, GameBiller, Respawna) are moving fast and are cheap or free at the low end.
- Marketplaces (District, RushBee discovery) may own the customer relationship.
- PC-heavy venues will keep choosing ggLeap/iCafeCloud/SENET until we have a PC agent.
