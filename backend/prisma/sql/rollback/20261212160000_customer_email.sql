-- Rollback for 20261212160000_customer_email (fails if email-only customers exist: delete or give them a phone first)
ALTER TABLE "food_orders" DROP CONSTRAINT IF EXISTS "food_orders_customerId_fkey";
ALTER TABLE "sessions" DROP CONSTRAINT IF EXISTS "sessions_customerId_fkey";
ALTER TABLE "reservations" DROP CONSTRAINT IF EXISTS "reservations_customerId_fkey";
ALTER TABLE "food_orders" DROP COLUMN IF EXISTS "customerId";
ALTER TABLE "sessions" DROP COLUMN IF EXISTS "customerId";
ALTER TABLE "reservations" DROP COLUMN IF EXISTS "customerId";
ALTER TABLE "reservations" DROP COLUMN IF EXISTS "customerEmail";
DROP INDEX IF EXISTS "customers_tenantId_email_key";
ALTER TABLE "customers" DROP COLUMN IF EXISTS "email";
ALTER TABLE "customers" DROP COLUMN IF EXISTS "phoneVerifiedAt";
ALTER TABLE "customers" ALTER COLUMN "phone" SET NOT NULL;
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261212160000_customer_email';
