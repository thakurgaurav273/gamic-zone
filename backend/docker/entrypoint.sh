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
    # `db push` before migrations existed). Its shape can't be matched to a point in the
    # migration history (later migrations carry raw SQL: backfills, CHECKs, guards), so in
    # development we move the old tables aside into a backup schema and migrate a clean one.
    # Nothing is deleted: the old data stays in "legacy_<timestamp>" for inspection.
    if echo "$output" | grep -q "P3005" && [ "$ARCHIVE_UNMIGRATED_DB" = "true" ]; then
      backup="legacy_$(date +%Y%m%d%H%M%S)"
      echo "⏳ Database has tables but no migration history. Moving them to schema \"$backup\" and migrating a fresh schema..."
      printf 'ALTER SCHEMA public RENAME TO %s;\nCREATE SCHEMA public;\n' "$backup" \
        | npx prisma db execute --stdin --schema prisma/schema.prisma
      npx prisma migrate deploy
      echo "✅ Old tables kept in schema \"$backup\" (drop it when no longer needed)."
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
