#!/bin/sh
# Prepares the database, then runs the container command.
set -e

echo "⏳ Generating Prisma client..."
npx prisma generate >/dev/null

if [ -d prisma/migrations ] && [ -n "$(ls -A prisma/migrations 2>/dev/null)" ]; then
  echo "⏳ Applying migrations..."
  if output=$(npx prisma migrate deploy 2>&1); then
    echo "$output"
  else
    echo "$output"
    # P3005 = database already has tables but no migration history (it was created with
    # `db push`). In development we can mark the baseline as applied and continue.
    if echo "$output" | grep -q "P3005" && [ "$BASELINE_EXISTING_DB" = "true" ]; then
      echo "⏳ Existing database without migration history: syncing it to the schema, then marking 0_init as applied..."
      npx prisma db push --skip-generate
      npx prisma migrate resolve --applied 0_init
      npx prisma migrate deploy
    else
      echo "❌ Migrations failed. Not starting the server."
      exit 1
    fi
  fi
else
  # No migration history yet: sync the schema directly (development convenience).
  # Run `npm run db:baseline` once to switch to versioned migrations.
  echo "⏳ No migrations found, pushing schema..."
  npx prisma db push --skip-generate
fi

if [ "$SEED_ON_START" = "true" ]; then
  echo "🌱 Seeding database..."
  npx prisma db seed
fi

exec "$@"
