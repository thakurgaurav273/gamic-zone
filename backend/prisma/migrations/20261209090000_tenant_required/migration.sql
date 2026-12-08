-- Phase 1, step 4: every business row must belong to a tenant; uniques become per-tenant.
-- NOT NULL is a CHECK constraint (Prisma ignores CHECKs, so schema.prisma keeps tenantId optional in types and the
-- default-scope extension in src/lib/tenancy.ts fills it). Added NOT VALID then validated to keep locks short.
-- Rollback: prisma/sql/rollback/20261209090000_tenant_required.sql

-- Fail with a clear message (instead of a constraint violation) if the backfill missed anything.
DO $$
DECLARE t text; n bigint;
BEGIN
  FOREACH t IN ARRAY ARRAY['activities', 'activity_units', 'reservations', 'waiting_queue', 'sessions', 'menu_categories', 'menu_items', 'food_orders', 'food_order_items', 'payment_events', 'inventory_categories', 'inventory_items', 'equipment_assignments', 'maintenance_logs', 'stock_transactions'] LOOP
    EXECUTE format('SELECT count(*) FROM %I WHERE "tenantId" IS NULL', t) INTO n;
    IF n > 0 THEN
      RAISE EXCEPTION 'Table % has % row(s) without tenantId. Re-run the backfill (migration 20261208180100) or assign them, then retry.', t, n;
    END IF;
  END LOOP;
END $$;

ALTER TABLE "activities" ADD CONSTRAINT "activities_tenantId_not_null" CHECK ("tenantId" IS NOT NULL) NOT VALID;
ALTER TABLE "activity_units" ADD CONSTRAINT "activity_units_tenantId_not_null" CHECK ("tenantId" IS NOT NULL) NOT VALID;
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_tenantId_not_null" CHECK ("tenantId" IS NOT NULL) NOT VALID;
ALTER TABLE "waiting_queue" ADD CONSTRAINT "waiting_queue_tenantId_not_null" CHECK ("tenantId" IS NOT NULL) NOT VALID;
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_tenantId_not_null" CHECK ("tenantId" IS NOT NULL) NOT VALID;
ALTER TABLE "menu_categories" ADD CONSTRAINT "menu_categories_tenantId_not_null" CHECK ("tenantId" IS NOT NULL) NOT VALID;
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_tenantId_not_null" CHECK ("tenantId" IS NOT NULL) NOT VALID;
ALTER TABLE "food_orders" ADD CONSTRAINT "food_orders_tenantId_not_null" CHECK ("tenantId" IS NOT NULL) NOT VALID;
ALTER TABLE "food_order_items" ADD CONSTRAINT "food_order_items_tenantId_not_null" CHECK ("tenantId" IS NOT NULL) NOT VALID;
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_tenantId_not_null" CHECK ("tenantId" IS NOT NULL) NOT VALID;
ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_tenantId_not_null" CHECK ("tenantId" IS NOT NULL) NOT VALID;
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_tenantId_not_null" CHECK ("tenantId" IS NOT NULL) NOT VALID;
ALTER TABLE "equipment_assignments" ADD CONSTRAINT "equipment_assignments_tenantId_not_null" CHECK ("tenantId" IS NOT NULL) NOT VALID;
ALTER TABLE "maintenance_logs" ADD CONSTRAINT "maintenance_logs_tenantId_not_null" CHECK ("tenantId" IS NOT NULL) NOT VALID;
ALTER TABLE "stock_transactions" ADD CONSTRAINT "stock_transactions_tenantId_not_null" CHECK ("tenantId" IS NOT NULL) NOT VALID;

ALTER TABLE "activities" VALIDATE CONSTRAINT "activities_tenantId_not_null";
ALTER TABLE "activity_units" VALIDATE CONSTRAINT "activity_units_tenantId_not_null";
ALTER TABLE "reservations" VALIDATE CONSTRAINT "reservations_tenantId_not_null";
ALTER TABLE "waiting_queue" VALIDATE CONSTRAINT "waiting_queue_tenantId_not_null";
ALTER TABLE "sessions" VALIDATE CONSTRAINT "sessions_tenantId_not_null";
ALTER TABLE "menu_categories" VALIDATE CONSTRAINT "menu_categories_tenantId_not_null";
ALTER TABLE "menu_items" VALIDATE CONSTRAINT "menu_items_tenantId_not_null";
ALTER TABLE "food_orders" VALIDATE CONSTRAINT "food_orders_tenantId_not_null";
ALTER TABLE "food_order_items" VALIDATE CONSTRAINT "food_order_items_tenantId_not_null";
ALTER TABLE "payment_events" VALIDATE CONSTRAINT "payment_events_tenantId_not_null";
ALTER TABLE "inventory_categories" VALIDATE CONSTRAINT "inventory_categories_tenantId_not_null";
ALTER TABLE "inventory_items" VALIDATE CONSTRAINT "inventory_items_tenantId_not_null";
ALTER TABLE "equipment_assignments" VALIDATE CONSTRAINT "equipment_assignments_tenantId_not_null";
ALTER TABLE "maintenance_logs" VALIDATE CONSTRAINT "maintenance_logs_tenantId_not_null";
ALTER TABLE "stock_transactions" VALIDATE CONSTRAINT "stock_transactions_tenantId_not_null";

-- DropIndex
DROP INDEX "menu_categories_name_key";

-- DropIndex
DROP INDEX "menu_categories_slug_key";

-- DropIndex
DROP INDEX "inventory_categories_name_key";

-- DropIndex
DROP INDEX "inventory_items_sku_key";

-- CreateIndex
CREATE UNIQUE INDEX "menu_categories_tenantId_name_key" ON "menu_categories"("tenantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "menu_categories_tenantId_slug_key" ON "menu_categories"("tenantId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_categories_tenantId_name_key" ON "inventory_categories"("tenantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_tenantId_sku_key" ON "inventory_items"("tenantId", "sku");
