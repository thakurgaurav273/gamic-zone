#!/bin/sh
# Prepares the database, then runs the container command.
set -e

echo "⏳ Generating Prisma client..."
npx prisma generate >/dev/null

if [ -d prisma/migrations ] && [ -n "$(ls -A prisma/migrations 2>/dev/null)" ]; then
  echo "⏳ Applying migrations..."
  npx prisma migrate deploy
else
  # No migration history yet: sync the schema directly (development convenience).
  echo "⏳ No migrations found, pushing schema..."
  npx prisma db push --skip-generate
fi

if [ "$SEED_ON_START" = "true" ]; then
  echo "🌱 Seeding database..."
  npx prisma db seed
fi

exec "$@"
