# A3 House of Friends — Backend (v2)

Express + TypeScript API for queue, booking, food ordering and inventory.

- ✅ PostgreSQL with Prisma ORM (`prisma/schema.prisma`)
- ✅ Redis for locks, session timer state and the Socket.io adapter
- ✅ Socket.io real-time updates
- ✅ JWT auth with admin / staff / chef roles
- ✅ Razorpay payments + webhooks
- ✅ Cron jobs for session start/end, reservation expiry and timer broadcasts

## Running

The easiest way is Docker from the repo root (`docker compose up --build`), see the root
[README](../README.md). To run the API directly on your machine:

```bash
docker compose up -d postgres redis   # from repo root, or use your own Postgres/Redis
cp .env.example .env
npm install                           # also runs prisma generate
npm run db:push                       # create tables from schema.prisma
npm run db:seed                       # admin user + sample data
npm run dev                           # http://localhost:3001
```

### Database scripts

| Script | What it does |
|--------|--------------|
| `npm run db:generate` | Regenerate the Prisma client after editing the schema |
| `npm run db:push` | Sync the schema to the database without migration files |
| `npm run db:migrate -- --name <name>` | Create + apply a migration (development) |
| `npm run db:deploy` | Apply committed migrations (production) |
| `npm run db:seed` | Idempotent seed: admin/staff/chef users, sample activities, menu, inventory |
| `npm run db:studio` | Prisma Studio DB browser |

### Environment variables

See `.env.example`. The important ones:

- `DATABASE_URL` – Postgres connection string
- `REDIS_URL` – Redis connection string
- `JWT_SECRET` – secret for signing tokens
- `FRONTEND_URL` – allowed CORS origin
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `SEED_SAMPLE_DATA` – used by the seed
- `SEED_ON_START` – Docker only: run the seed every time the container starts

## API Endpoints

### Authentication
- `POST /api/auth/login` - Login
- `GET /api/auth/profile` - Get current user profile

### Activities
- `GET /api/activities` - Get all activities
- `GET /api/activities/:id` - Get activity by ID
- `POST /api/activities` - Create activity (Admin)
- `PUT /api/activities/:id` - Update activity (Admin)
- `DELETE /api/activities/:id` - Delete activity (Admin)

### Sessions
- `POST /api/sessions` - Create session
- `GET /api/sessions/:id` - Get session by ID
- `GET /api/sessions` - Get active sessions (Staff/Admin)
- `POST /api/sessions/:id/extend` - Extend session (Staff/Admin)
- `POST /api/sessions/:id/end` - End session (Staff/Admin)

### Orders
- `GET /api/orders/menu` - Get menu items
- `POST /api/orders` - Create order
- `GET /api/orders/:id` - Get order by ID
- `GET /api/orders` - Get all orders (Staff/Admin)
- `PUT /api/orders/:id/status` - Update order status (Staff/Admin)

### Payments
- `POST /api/payments/create-order` - Create Razorpay order
- `POST /api/payments/verify` - Verify payment
- `POST /api/payments/offline` - Mark offline payment (Staff/Admin)
- `POST /api/payments/webhook` - Razorpay webhook

## Database Schema

Tables (see `prisma/schema.prisma`): `users`, `activities`, `activity_units`, `reservations`,
`waiting_queue`, `sessions`, `menu_categories`, `menu_items`, `food_orders`,
`food_order_items`, `payment_events`, `inventory_categories`, `inventory_items`,
`equipment_assignments`, `maintenance_logs`, `stock_transactions`.

All primary keys are UUIDs. Status/type columns are text holding the same values as v1
(e.g. `per-minute`, `pending_approval`). `qrContext`, `pauseHistory`, `challengeData` and
payment payloads are `jsonb`.

## Project Structure

```
backend/
├── prisma/
│   ├── schema.prisma    # Database schema
│   └── seed.ts          # Seed script
├── docker/
│   └── entrypoint.sh    # Container start: generate, migrate/push, seed
├── src/
│   ├── config/          # Prisma client, Redis
│   ├── controllers/     # Request handlers
│   ├── jobs/            # Cron jobs
│   ├── lib/             # Pricing, queue manager, lookups
│   ├── middleware/      # Auth, validation, error handling
│   ├── routes/          # API routes
│   ├── types/           # Shared domain types
│   ├── websocket/       # Socket.io server
│   └── server.ts        # Entry point
├── Dockerfile
└── .env.example
```

## License

ISC
