-- Rate card: player prices and longer-session discounts per activity, station label and extra per hour,
-- venue happy hours, and the player count and price breakdown on bookings and sessions. Additive only;
-- every default prices existing activities exactly as before.
-- Rollback: prisma/sql/rollback/20261216170000_rate_card.sql

-- AlterTable
ALTER TABLE "activities" ADD COLUMN     "durationDiscounts" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "playerRates" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "activity_units" ADD COLUMN     "extraPerHour" DOUBLE PRECISION,
ADD COLUMN     "label" VARCHAR(40);

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "happyHours" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "reservations" ADD COLUMN     "players" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "priceDetails" JSONB;

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "players" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "priceDetails" JSONB;
