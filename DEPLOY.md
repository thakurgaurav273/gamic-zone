# Deploying Joyrack on Dokploy

One Dokploy **Docker Compose** service runs everything from `docker-compose.dokploy.yml`:

| Address | Service | Port | What it is |
|---|---|---|---|
| `joyrack.rentrik.in` | `site` | 80 | Marketing site for venue owners |
| `app-joyrack.rentrik.in` | `frontend` | 80 | Player app, `/admin` (staff) and `/chef` (kitchen) |
| `api-joyrack.rentrik.in` | `backend` | 3001 | API and live updates (WebSocket) |
| (private) | `postgres`, `redis` | | Database and cache, never exposed |

Traefik (built into Dokploy) handles HTTPS with Let's Encrypt for every domain.

## 1. DNS

At the registrar for `rentrik.in`, point these names at your Dokploy server's public IP:

| Type | Name | Value |
|---|---|---|
| A | `joyrack` | server IP |
| A | `app-joyrack` | server IP |
| A | `api-joyrack` | server IP |

Or one wildcard record, `A *` to the server IP, plus `A @`. The wildcard means every future venue
subdomain (`a3.rentrik.in`, `xyz.rentrik.in`) already resolves; you only add it in Dokploy.
Remove any old A/AAAA/CNAME records for these names first.

## 2. Create the service

1. Dokploy: **Projects > your project > Create Service > Compose**.
2. **Provider**: GitHub (or Git), this repository, branch `main` (or `feature/customer-app` to test it first).
3. **Compose path**: `./docker-compose.dokploy.yml`. Compose type: **Docker Compose**.
4. Save.

## 3. Environment

Open the **Environment** tab and paste `.env.dokploy.example`, filled in:

- `POSTGRES_PASSWORD`, `JWT_SECRET` (`openssl rand -hex 32`), `ADMIN_PASSWORD`: required, deploy fails without them.
- `ADMIN_USERNAME` / `ADMIN_PASSWORD` create the first admin on the first start only. Changing them later
  does not create another admin or reset the password; do that in the admin panel.
- `RAZORPAY_*`: from the Razorpay dashboard. Leave empty to take only counter payments.
- `OTP_PROVIDER`: leave **empty** (phone sign-in off) until an SMS/WhatsApp provider is added.
  `dev` turns on the fixed code `123456` for anyone: private demos only.
- `RESEND_API_KEY`, `EMAIL_FROM`: email through Resend (see "Email" below). Without a key there is no venue
  sign-up, password reset, staff invite or player email sign-in.
- `TENANCY_MODE=enforce`: every venue only sees its own data. Keep it on; venue sign-up refuses to open without it.

`PUBLIC_*` and `CONTACT_EMAIL` are baked into the app and site at build time. Change them, then redeploy.

## 4. Domains

In the **Domains** tab, add one entry per row (HTTPS on, certificate: Let's Encrypt):

| Service | Host | Port |
|---|---|---|
| `site` | `joyrack.rentrik.in` | 80 |
| `frontend` | `app-joyrack.rentrik.in` | 80 |
| `backend` | `api-joyrack.rentrik.in` | 3001 |

Compose domains are applied on deploy, so redeploy after adding or changing one.

## 5. Deploy

Click **Deploy**. On first start the backend applies every database migration and creates the admin
login and the venue. Check:

- `https://api-joyrack.rentrik.in/health` returns `{"status":"ok"}`
- `https://app-joyrack.rentrik.in` shows the activities; `https://app-joyrack.rentrik.in/admin/login` signs in
- `https://joyrack.rentrik.in` shows the marketing site

Then in Razorpay set the webhook URL to `https://api-joyrack.rentrik.in/api/payments/webhook` with the same
secret as `RAZORPAY_WEBHOOK_SECRET`.

QR codes for tables: `https://app-joyrack.rentrik.in/?table=7` (one per table or zone).

## Updates

Push to the branch, then **Deploy** (or turn on auto-deploy in the service's settings).
Migrations run automatically on every start; a failed migration stops the backend instead of
starting on a half-migrated database.

## Backups

The database lives in the `pgdata` volume. Set up a scheduled backup in Dokploy (**Volume Backups**
on the compose service, or a cron `pg_dump` to S3-compatible storage) before taking real bookings.

## Email (Resend)

1. In Resend, add the domain `rentrik.in` and create the DNS records it lists (SPF, DKIM, and the MX for the
   bounce subdomain) at your DNS provider. Wait until Resend shows it as **Verified**.
2. Create an API key with **Sending access** and put it in `RESEND_API_KEY`.
3. `EMAIL_FROM` must use that domain, e.g. `Joyrack <no-reply@rentrik.in>`. `EMAIL_REPLY_TO` is where replies go.
4. Redeploy. Test: open `/admin/forgot-password` on the app and ask for a link for your admin email.

Emails sent: confirm email (venue sign-up), password reset, staff invites, email change, player sign-in codes,
booking confirmations to players who gave an email, and a "new booking" email to venue admins
(`BOOKING_ALERTS=off` stops that one).

## Venue accounts

- New venues sign up at `https://app-joyrack.rentrik.in/admin/signup` (linked from the site). They confirm
  their email, then land in their own empty admin panel. `VENUE_SIGNUP=closed` turns sign-up off.
- Each venue's players book at `https://app-joyrack.rentrik.in/?v=<venue-slug>`. The admin **Team** page shows
  the link to print as a QR code. Without `?v=` the app shows the original venue (`SEED_TENANT_SLUG`).
- Owners invite staff and kitchen from **Team**; each person sets their own password from the email.
- Everyone signs in with email or username at `/admin/login`, and can reset a forgotten password by email.
  An account without an email (like the first `admin`) should add one under **Account** first.
- Payments: every venue uses the Razorpay keys in this environment for now.

## Adding a venue on its own domain

1. Create the venue by sign-up (above), or its tenant and branch by SQL.
2. Dokploy **Domains**: add `xyz.rentrik.in` to the `frontend` service, port 80, and redeploy.
3. Map the hostname to the venue:

   ```sql
   INSERT INTO tenant_domains (id, "tenantId", "branchId", hostname, "verifiedAt", "createdAt", "updatedAt")
   VALUES (gen_random_uuid(), '<tenant id>', '<branch id or NULL>', 'xyz.rentrik.in', now(), now(), now());
   ```

4. Requests without a mapped domain or `?v=` link use `DEFAULT_TENANT_SLUG`, else `SEED_TENANT_SLUG`.

`FRONTEND_URL` already allows `https://*.rentrik.in`, so the API accepts the new subdomain without changes.

## Troubleshooting

- **404 from Traefik**: the domain isn't on a running service. Check the Domains tab, then redeploy.
- **Bad gateway**: the container isn't healthy yet. Check the backend logs (migrations run first).
- **CORS errors in the browser**: the app's address isn't in `FRONTEND_URL`.
- **App still calls the old API address**: `PUBLIC_API_URL` is baked in at build time. Redeploy.
