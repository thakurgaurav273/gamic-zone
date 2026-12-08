-- Guard: a unit (station) can have at most one active or paused session.
-- The application already claims units atomically (lib/units.ts); this makes the database
-- refuse a second running session even if a future code path forgets to.
--
-- Prisma cannot express partial indexes, so this lives in raw SQL. When generating future
-- migrations, check that Prisma does not try to DROP "sessions_one_active_per_unit".

DO $$
BEGIN
  IF EXISTS (
    SELECT "unitId"
    FROM "sessions"
    WHERE "status" IN ('active', 'paused')
    GROUP BY "unitId"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add guard: some stations have more than one active/paused session. End the duplicates from the staff panel, then restart the backend.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "sessions_one_active_per_unit"
  ON "sessions" ("unitId")
  WHERE "status" IN ('active', 'paused');
