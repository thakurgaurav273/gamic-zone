# Product Strategy

Inputs: [Market research](MARKET_RESEARCH.md) · [Competitive analysis](COMPETITIVE_ANALYSIS.md) · [Baseline audit](../implementation/BASELINE_AUDIT.md).
Items marked **(hypothesis)** must be validated with venue owners before they drive pricing or roadmap commitments.

## 1. Where to play

**Beachhead:** Indian multi-activity gaming lounges (consoles + tables + sims + café), 5–40 stations, owner-operated,
1–3 branches. Reasons:
- It is A3's own model, so we have a live reference customer and real workflows.
- PC-first incumbents under-serve it (their core is a Windows shell); console-first tools skip online payment and finance.
- Indian payment and messaging rails (Razorpay/UPI, WhatsApp, GST) are table stakes we already partly have.

**Expansion order:** chains/franchises (white-label, consolidated reporting) → PC-heavy cafés (after PC agent) →
VR/sim/bowling/arcade (resource engine already generic) → outside India (tax/payment adapters).

## 2. How to win

| Pillar | What we build | Competitive proof point |
|---|---|---|
| **Guest-first QR** | Station/table/zone QR → book, pay, live timer, extend, pause, order food, receipts; no app, no signup; branded per venue | None of the profiled competitors pairs a no-signup QR flow with online payment (GameClub has QR screens but no online booking payment) |
| **One engine, any activity** | Configurable resource types + pricing rules (per-minute, hourly, blocks, packs, peak, happy hour, per-player) | Competitors are PC-first or console-first |
| **Owner trust (finance)** | Ledger, reconciliation of gateway vs cash vs expected, shift close, GST invoices, P&L | Only Respawna advertises P&L; nobody advertises reconciliation |
| **Automation you can see** | Rules engine with run history, retries and approvals | Competitors list alerts, not workflows (hypothesis — verify) |
| **Your brand everywhere** | Custom domain, theme, receipts, messages, QR artwork | Branding is a top-tier or paid add-on elsewhere |

## 3. Pricing & packaging (recommendation — not final)

Market anchors found: GameBiller free ≤5 stations; RushBee ₹250/console and ₹350/PC per month; Respawna "from ₹299/month";
iCafeCloud USD 2.00–2.50/PC; ggLeap from $5/PC; GameClub $10/booth (all ✅/⚠️ per research doc).

Recommended structure **(hypothesis)**: per-station pricing with a free tier, plans as data (never hard-coded):

| Plan | For | Indicative price (hypothesis) | Limits (configurable) |
|---|---|---|---|
| Starter | Up to 5 stations, 1 branch | Free | Core sessions, QR booking, Razorpay, basic reports, platform branding visible |
| Growth | Single venue | ~₹199–249 per station / month | Food & KDS, inventory, memberships, WhatsApp receipts, automation (limited runs) |
| Professional | Multi-branch | ~₹299–349 per station / month | Multi-branch, finance suite (ledger, reconciliation, P&L), full automation, white-label subdomain |
| Enterprise | Chains / franchises | Custom | Custom domain, SSO, data retention, API, SLA, hardware agent |

Validate with 15–20 owner interviews and a 3-venue pilot before publishing prices. Payment-gateway fees are
the venue's own (their Razorpay account) — we do not take a cut at launch **(hypothesis; revisit with Razorpay Route)**.

## 4. Go-to-market (outline)

1. A3 House of Friends as tenant #1 and case study (real numbers after 60 days).
2. Pilot with 3–5 nearby Mumbai lounges; hands-on onboarding; weekly feedback.
3. Self-serve signup + QR print kit once onboarding < 30 minutes.
4. Content: "close your day in 2 minutes" (reconciliation) and "no app needed" (QR) as the two hooks.

## 5. Metrics

Activation: first paid session within 24 h of signup. Retention: weekly active venues. Value: % of revenue
flowing through online payment; reconciliation difference per day; avg. minutes to close a shift.
Reliability: double bookings (target 0), duplicate charges (0), cross-tenant incidents (0).

## 6. Biggest risks

| Risk | Mitigation |
|---|---|
| Cheap/free Indian competitors | Win on reliability, finance and white-label, not price |
| PC-heavy venues need a shell | Defer; partner/integrate before building |
| Scope (this brief is a 12–18-month programme) | Strict phase gates; ship the commercially viable core first |
| Single developer capacity | Modular monolith, strong tests, no microservices |
| Tax/legal mistakes | Rates as config; CA and legal review before launch |
