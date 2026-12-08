# Automation Engine

Status: **proposed**. Today (exists): six node-cron jobs in `backend/src/jobs/sessionManager.ts` that run in every
backend process, have no history, no retries and no idempotency.

## 1. Is BullMQ the right fit?

Yes, for this stack and stage:
- Redis is already deployed (sessions state, Socket.io adapter).
- BullMQ provides delayed jobs (e.g. "end this session at 18:42"), repeatable jobs that run once cluster-wide,
  retries with backoff, rate limits per queue, and job events for history.
- Alternatives: **pg-boss** (Postgres-only, simpler ops, slower at scale) is a reasonable fallback if Redis ever
  becomes a burden; **Temporal** is excellent for long workflows but too heavy for a single-developer team now.
- Durability caveat: Redis is not the system of record. The **outbox** in Postgres is; BullMQ is the delivery
  mechanism, and every job can be re-derived from Postgres state.

## 2. Building blocks

```
 domain service ──(same tx)──► outbox_events ──relay──► BullMQ "events" queue
                                                            │
                         ┌──────────────────────────────────┼─────────────────────────┐
                         ▼                                  ▼                         ▼
             built-in handlers (system)          rule matcher (tenant rules)    projections (reports)
             e.g. session.end timer,             automation_rules where        e.g. daily summary rows
             booking hold expiry                 trigger matches                    
                         │                                  │
                         └──────────────► actions (idempotent, policy-checked) ◄──────┘
                                                  │
                                       automation_runs (history, status, error, retries)
```

| Concept | Definition |
|---|---|
| Trigger | `event` (e.g. `session.ended`), `schedule` (cron in branch time zone), or `delay` (N minutes after an event) |
| Condition | JSON expression over event payload + tenant context (e.g. `order.total > 50000`, `customer.visits_30d == 0`) |
| Action | Allow-listed typed action: `notify`, `send_whatsapp_template`, `create_task`, `apply_discount_code`, `advance_queue`, `flag_for_review`, `webhook` |
| Policy | `auto` / `require_approval` / `disabled`; financial actions (refund, write-off, wallet credit above limit) are always `require_approval` |
| Idempotency | Run key = `rule_id + trigger_event_id` (unique); actions carry their own idempotency keys to providers |
| Retry | Exponential backoff, max attempts per action type; poison jobs move to a dead-letter queue visible to the tenant |

## 3. System automations (replace the cron jobs first)

| Today | Becomes | Guarantee |
|---|---|---|
| Every 30 s scan for sessions to end | Delayed job scheduled at `planned_end_at` when a session starts/extends/resumes; on fire, re-read the row and end only if still due | Exactly-once effect; survives restart (rescheduled on boot from DB) |
| Every minute expire unpaid reservations | Delayed job at `hold_expires_at` | Same |
| Every minute start scheduled sessions | Delayed job at `starts_at` | No 5-minute window bug |
| Every 10 s broadcast timers | Clients compute countdown from server timestamps; server emits only on state change | Less load; correct after restarts |
| 5-minute warning | Delayed job at `planned_end_at − 5 min` | — |

## 4. Tenant automations (catalogue, built progressively)

Booking: confirmation, reminders, no-show release after grace period, waitlist offer, abandoned booking recovery.
Session: end warnings, auto-complete, unusual activity (e.g. paused > 30 min) alert.
Finance: daily summary to owner on WhatsApp/email, shift-close discrepancy alert, unreconciled gateway payment alert.
Inventory: low/out-of-stock alert, reorder suggestion, maintenance due.
Customer: membership expiry, birthday offer, inactive 30 days, referral reward (credit requires approval).
Staff: shift reminder, pending approvals digest.

Each is a **template** a tenant enables and tunes; templates are data, not code paths.

## 5. Observability

`automation_runs` table + tenant UI: trigger, matched rule, actions, status, attempts, error, duration.
Platform metrics: queue depth, lag, failure rate per action type; alert on lag > 60 s.

## 6. Tests

Idempotency (same event twice → one effect), restart (kill worker mid-run → completes once), clock (fake timers
for delayed jobs), policy (financial action never auto-executes), tenant scoping (rule of A never sees B's events).
