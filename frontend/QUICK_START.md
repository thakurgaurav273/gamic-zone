# Quick Start

v2 runs on PostgreSQL + Redis and the whole stack starts with Docker from the repo root:

```bash
docker compose up --build
```

- Frontend: http://localhost:8081
- Admin: http://localhost:8081/admin/login (`admin` / `admin123`)
- API: http://localhost:3001/api

See the root [README](../README.md) for running without Docker, environment variables and
production builds.

## Frontend environment variables

`frontend/.env` (only needed when running Vite outside Docker; see `.env.example`):

```env
VITE_API_URL=http://localhost:3001/api
VITE_WS_URL=http://localhost:3001
```
