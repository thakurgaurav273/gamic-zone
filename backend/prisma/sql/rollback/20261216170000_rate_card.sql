-- Rollback for 20261216170000_rate_card (drops rate card settings; bookings keep their amounts)
ALTER TABLE "activities" DROP COLUMN IF EXISTS "durationDiscounts", DROP COLUMN IF EXISTS "playerRates";
ALTER TABLE "activity_units" DROP COLUMN IF EXISTS "extraPerHour", DROP COLUMN IF EXISTS "label";
ALTER TABLE "branches" DROP COLUMN IF EXISTS "happyHours";
ALTER TABLE "reservations" DROP COLUMN IF EXISTS "players", DROP COLUMN IF EXISTS "priceDetails";
ALTER TABLE "sessions" DROP COLUMN IF EXISTS "players", DROP COLUMN IF EXISTS "priceDetails";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261216170000_rate_card';
