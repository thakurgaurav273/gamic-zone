-- Rollback for 20261209090000_tenant_required: drops the NOT NULL checks and restores global uniques.
-- Restoring a global unique fails if two tenants now share a name/slug/SKU; resolve those rows first.
-- Take a backup, then: psql "$DATABASE_URL" -f prisma/sql/rollback/20261209090000_tenant_required.sql
-- and revert schema.prisma + delete the migration folder.
BEGIN;
ALTER TABLE "activities" DROP CONSTRAINT IF EXISTS "activities_tenantId_not_null";
ALTER TABLE "activity_units" DROP CONSTRAINT IF EXISTS "activity_units_tenantId_not_null";
ALTER TABLE "reservations" DROP CONSTRAINT IF EXISTS "reservations_tenantId_not_null";
ALTER TABLE "waiting_queue" DROP CONSTRAINT IF EXISTS "waiting_queue_tenantId_not_null";
ALTER TABLE "sessions" DROP CONSTRAINT IF EXISTS "sessions_tenantId_not_null";
ALTER TABLE "menu_categories" DROP CONSTRAINT IF EXISTS "menu_categories_tenantId_not_null";
ALTER TABLE "menu_items" DROP CONSTRAINT IF EXISTS "menu_items_tenantId_not_null";
ALTER TABLE "food_orders" DROP CONSTRAINT IF EXISTS "food_orders_tenantId_not_null";
ALTER TABLE "food_order_items" DROP CONSTRAINT IF EXISTS "food_order_items_tenantId_not_null";
ALTER TABLE "payment_events" DROP CONSTRAINT IF EXISTS "payment_events_tenantId_not_null";
ALTER TABLE "inventory_categories" DROP CONSTRAINT IF EXISTS "inventory_categories_tenantId_not_null";
ALTER TABLE "inventory_items" DROP CONSTRAINT IF EXISTS "inventory_items_tenantId_not_null";
ALTER TABLE "equipment_assignments" DROP CONSTRAINT IF EXISTS "equipment_assignments_tenantId_not_null";
ALTER TABLE "maintenance_logs" DROP CONSTRAINT IF EXISTS "maintenance_logs_tenantId_not_null";
ALTER TABLE "stock_transactions" DROP CONSTRAINT IF EXISTS "stock_transactions_tenantId_not_null";
DROP INDEX IF EXISTS "menu_categories_tenantId_name_key";
DROP INDEX IF EXISTS "menu_categories_tenantId_slug_key";
DROP INDEX IF EXISTS "inventory_categories_tenantId_name_key";
DROP INDEX IF EXISTS "inventory_items_tenantId_sku_key";
CREATE UNIQUE INDEX "menu_categories_name_key" ON "menu_categories"("name");
CREATE UNIQUE INDEX "menu_categories_slug_key" ON "menu_categories"("slug");
CREATE UNIQUE INDEX "inventory_categories_name_key" ON "inventory_categories"("name");
CREATE UNIQUE INDEX "inventory_items_sku_key" ON "inventory_items"("sku");
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261209090000_tenant_required';
COMMIT;
