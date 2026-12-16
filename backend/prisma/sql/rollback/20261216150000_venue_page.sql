-- Rollback for 20261216150000_venue_page (drops the venue page data: photos, profile fields, specs and game lists)
DROP TABLE IF EXISTS "venue_photos";
ALTER TABLE "branches" DROP COLUMN IF EXISTS "about", DROP COLUMN IF EXISTS "amenities", DROP COLUMN IF EXISTS "email",
  DROP COLUMN IF EXISTS "faq", DROP COLUMN IF EXISTS "hours", DROP COLUMN IF EXISTS "instagram",
  DROP COLUMN IF EXISTS "mapUrl", DROP COLUMN IF EXISTS "phone", DROP COLUMN IF EXISTS "rules", DROP COLUMN IF EXISTS "whatsapp";
ALTER TABLE "activities" DROP COLUMN IF EXISTS "features", DROP COLUMN IF EXISTS "games";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261216150000_venue_page';
