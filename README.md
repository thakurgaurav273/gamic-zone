# A3 House of Friends — v2

Queue, booking, food ordering and inventory system for A3 House of Friends.
This monorepo contains the React frontend and the Express API.

**v2 stack:** PostgreSQL (Prisma) + Redis, everything runnable with Docker.

## 📁 Project Structure

```
a3-house-of-friends/
├── frontend/                 # React + TypeScript + Vite
│   ├── Dockerfile            # dev (Vite) and prod (nginx) targets
│   └── nginx.conf
├── backend/                  # Express + TypeScript + Prisma
│   ├── prisma/
│   │   ├── schema.prisma     # Database schema
│   │   └── seed.ts           # Admin user + sample data
│   ├── docker/entrypoint.sh  # Runs migrations / seed, then the server
│   ├── Dockerfile            # dev (tsx watch) and prod targets
│   └── src/
├── docker-compose.yml        # Local dev stack (hot reload)
└── docker-compose.prod.yml   # Production-style stack
```

## ☁️ Production

Deployed on Dokploy from `docker-compose.dokploy.yml` (marketing site, app, API, Postgres, Redis on `rentrik.in`). Step-by-step: [DEPLOY.md](DEPLOY.md).

## 🚀 Quick Start (Docker — recommended)

Prerequisite: [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
npm run dev:local
```

One command: starts Docker Desktop if needed, builds and starts the stack, waits until the
backend (migrations + seed) and frontend are healthy, prints the URLs and logins, then follows
the logs. Ctrl+C stops following; the app keeps running. Related: `npm run dev:local:stop`,
`npm run dev:local:logs`, `npm run dev:local:reset` (wipes Postgres/Redis data). Plain
`docker compose up --build` still works.

That starts four containers:

| Service   | URL / port                     | Notes |
|-----------|--------------------------------|-------|
| frontend  | http://localhost:8081          | Vite dev server, hot reload from `./frontend` |
| backend   | http://localhost:3001/api      | `tsx watch`, hot reload from `./backend` |
| postgres  | `localhost:5433`               | user / password / db: `a3house` / `a3house` / `a3houseoffriends` |
| redis     | `localhost:6380`               | AOF persistence enabled |

On every start the backend container generates the Prisma client, syncs the schema
(or applies migrations once `backend/prisma/migrations/` exists) and runs the
idempotent seed.

**Logins created by the seed**

| Role  | Username | Password   |
|-------|----------|------------|
| admin | `admin`  | `admin123` |
| staff | `staff`  | `staff123` |
| chef  | `chef`   | `chef123`  |

Admin dashboard: http://localhost:8081/admin/login

### Useful commands

```bash
docker compose logs -f backend                          # follow API logs
docker compose exec backend npx prisma studio           # DB browser (port 5555, add -p if needed)
docker compose exec backend npm run db:seed             # re-run seed
docker compose exec postgres psql -U a3house a3houseoffriends
docker compose down                                     # stop
docker compose down -v                                  # stop and wipe Postgres/Redis data
```

Postgres and Redis use host ports 5433/6380 so they don't clash with a local install; change them with
`POSTGRES_HOST_PORT` / `REDIS_HOST_PORT`.

Razorpay keys are optional for local work; set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`
and `RAZORPAY_WEBHOOK_SECRET` in a root `.env` file and compose will pass them through.

### After changing `schema.prisma`

During early v2 development the container uses `prisma db push`. When you want versioned
migrations, create the first one and commit it:

```bash
docker compose exec backend npx prisma migrate dev --name init
```

From then on the entrypoint runs `prisma migrate deploy` instead of `db push`.

## 🧪 Tests

```bash
npm test --workspace=backend          # unit tests (vitest)
cd e2e && npm install && npm run install:browsers && npm test   # QR journey E2E, needs the stack running
```
See `e2e/README.md` for what the E2E suite covers and its side effects.

## 🖥️ Running without Docker for the app

You can still run only the databases in Docker and the app on your machine:

```bash
docker compose up -d postgres redis
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
npm install
npm run db:push --workspace=backend
npm run db:seed --workspace=backend
npm run dev
```

## 🏭 Production-style stack

```bash
JWT_SECRET=$(openssl rand -hex 32) ADMIN_PASSWORD=change-me \
  docker compose -f docker-compose.prod.yml up --build -d
```

Frontend on http://localhost:8080 (nginx), API on http://localhost:3001. Set
`PUBLIC_API_URL` / `PUBLIC_WS_URL` to the public API address before building for a real host.

## 🏗️ Technology Stack

**Frontend:** React 18, TypeScript, Vite, React Router, TanStack Query, Socket.io client,
Radix UI, Tailwind CSS, Zod, React Hook Form

**Backend:** Express, TypeScript, PostgreSQL + Prisma, Redis (ioredis, Socket.io adapter),
Socket.io, JWT, Razorpay, bcryptjs, Zod, node-cron

## 🔄 What changed from v1 (MongoDB)

- Mongoose models → `backend/prisma/schema.prisma`. IDs are UUIDs; API responses use `id`
  only (no more `_id`).
- Order items are a real table (`food_order_items`); responses include each item's `name`.
- Related records are returned as nested objects next to the foreign key instead of replacing it,
  e.g. inventory items have `categoryId` **and** `category: { id, name, type }`; queue/approval
  entries have `activityId` **and** `activity`; assignments have `inventoryItem` / `serviceInstance`.
- Flexible fields (`qrContext`, `pauseHistory`, `challengeData`, payment `rawPayload`) are `jsonb`.
- Revenue reports use SQL `UNION` queries instead of aggregation pipelines.
- Deleting a menu item or unit that has history now retires it (unavailable / maintenance)
  instead of leaving dangling references.

## 🔌 API

Base URL `http://localhost:3001/api`. Main routes: `/auth`, `/activities`, `/sessions`,
`/reservations`, `/queue`, `/orders`, `/payments`, `/inventory`, `/revenue`. See
[backend/README.md](./backend/README.md).

## 📄 License

ISC
