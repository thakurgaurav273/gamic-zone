-- Rollback for 20261208180000_tenant_columns and 20261208180100_tenant_backfill.
-- Drops the tenantId/branchId columns (their FKs and indexes go with them). No business data is lost:
-- the columns only held the adopted tenant's id. Take a backup first, then:
--   psql "$DATABASE_URL" -f prisma/sql/rollback/20261208180000_tenant_columns.sql
-- and revert schema.prisma + delete both migration folders, or the next start re-applies them.
BEGIN;
ALTER TABLE "activities" DROP COLUMN IF EXISTS "tenantId", DROP COLUMN IF EXISTS "branchId";
ALTER TABLE "activity_units" DROP COLUMN IF EXISTS "tenantId";
ALTER TABLE "reservations" DROP COLUMN IF EXISTS "tenantId", DROP COLUMN IF EXISTS "branchId";
ALTER TABLE "waiting_queue" DROP COLUMN IF EXISTS "tenantId", DROP COLUMN IF EXISTS "branchId";
ALTER TABLE "sessions" DROP COLUMN IF EXISTS "tenantId", DROP COLUMN IF EXISTS "branchId";
ALTER TABLE "menu_categories" DROP COLUMN IF EXISTS "tenantId";
ALTER TABLE "menu_items" DROP COLUMN IF EXISTS "tenantId";
ALTER TABLE "food_orders" DROP COLUMN IF EXISTS "tenantId", DROP COLUMN IF EXISTS "branchId";
ALTER TABLE "food_order_items" DROP COLUMN IF EXISTS "tenantId";
ALTER TABLE "payment_events" DROP COLUMN IF EXISTS "tenantId";
ALTER TABLE "inventory_categories" DROP COLUMN IF EXISTS "tenantId";
ALTER TABLE "inventory_items" DROP COLUMN IF EXISTS "tenantId", DROP COLUMN IF EXISTS "branchId";
ALTER TABLE "equipment_assignments" DROP COLUMN IF EXISTS "tenantId";
ALTER TABLE "maintenance_logs" DROP COLUMN IF EXISTS "tenantId";
ALTER TABLE "stock_transactions" DROP COLUMN IF EXISTS "tenantId";
DELETE FROM "_prisma_migrations" WHERE "migration_name" IN ('20261208180000_tenant_columns', '20261208180100_tenant_backfill');
COMMIT;
