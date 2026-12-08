-- Phase 1, step 2: nullable tenantId (+ branchId) on business tables.
-- Rollback: prisma/sql/rollback/20261208180000_tenant_columns.sql

-- AlterTable
ALTER TABLE "activities" ADD COLUMN "tenantId" UUID,
ADD COLUMN "branchId" UUID;

-- AlterTable
ALTER TABLE "activity_units" ADD COLUMN "tenantId" UUID;

-- AlterTable
ALTER TABLE "reservations" ADD COLUMN "tenantId" UUID,
ADD COLUMN "branchId" UUID;

-- AlterTable
ALTER TABLE "waiting_queue" ADD COLUMN "tenantId" UUID,
ADD COLUMN "branchId" UUID;

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN "tenantId" UUID,
ADD COLUMN "branchId" UUID;

-- AlterTable
ALTER TABLE "menu_categories" ADD COLUMN "tenantId" UUID;

-- AlterTable
ALTER TABLE "menu_items" ADD COLUMN "tenantId" UUID;

-- AlterTable
ALTER TABLE "food_orders" ADD COLUMN "tenantId" UUID,
ADD COLUMN "branchId" UUID;

-- AlterTable
ALTER TABLE "food_order_items" ADD COLUMN "tenantId" UUID;

-- AlterTable
ALTER TABLE "payment_events" ADD COLUMN "tenantId" UUID;

-- AlterTable
ALTER TABLE "inventory_categories" ADD COLUMN "tenantId" UUID;

-- AlterTable
ALTER TABLE "inventory_items" ADD COLUMN "tenantId" UUID,
ADD COLUMN "branchId" UUID;

-- AlterTable
ALTER TABLE "equipment_assignments" ADD COLUMN "tenantId" UUID;

-- AlterTable
ALTER TABLE "maintenance_logs" ADD COLUMN "tenantId" UUID;

-- AlterTable
ALTER TABLE "stock_transactions" ADD COLUMN "tenantId" UUID;

-- CreateIndex
CREATE INDEX "activities_tenantId_idx" ON "activities"("tenantId");

-- CreateIndex
CREATE INDEX "activities_branchId_idx" ON "activities"("branchId");

-- CreateIndex
CREATE INDEX "activity_units_tenantId_idx" ON "activity_units"("tenantId");

-- CreateIndex
CREATE INDEX "reservations_tenantId_idx" ON "reservations"("tenantId");

-- CreateIndex
CREATE INDEX "reservations_branchId_idx" ON "reservations"("branchId");

-- CreateIndex
CREATE INDEX "waiting_queue_tenantId_idx" ON "waiting_queue"("tenantId");

-- CreateIndex
CREATE INDEX "waiting_queue_branchId_idx" ON "waiting_queue"("branchId");

-- CreateIndex
CREATE INDEX "sessions_tenantId_idx" ON "sessions"("tenantId");

-- CreateIndex
CREATE INDEX "sessions_branchId_idx" ON "sessions"("branchId");

-- CreateIndex
CREATE INDEX "menu_categories_tenantId_idx" ON "menu_categories"("tenantId");

-- CreateIndex
CREATE INDEX "menu_items_tenantId_idx" ON "menu_items"("tenantId");

-- CreateIndex
CREATE INDEX "food_orders_tenantId_idx" ON "food_orders"("tenantId");

-- CreateIndex
CREATE INDEX "food_orders_branchId_idx" ON "food_orders"("branchId");

-- CreateIndex
CREATE INDEX "food_order_items_tenantId_idx" ON "food_order_items"("tenantId");

-- CreateIndex
CREATE INDEX "payment_events_tenantId_idx" ON "payment_events"("tenantId");

-- CreateIndex
CREATE INDEX "inventory_categories_tenantId_idx" ON "inventory_categories"("tenantId");

-- CreateIndex
CREATE INDEX "inventory_items_tenantId_idx" ON "inventory_items"("tenantId");

-- CreateIndex
CREATE INDEX "inventory_items_branchId_idx" ON "inventory_items"("branchId");

-- CreateIndex
CREATE INDEX "equipment_assignments_tenantId_idx" ON "equipment_assignments"("tenantId");

-- CreateIndex
CREATE INDEX "maintenance_logs_tenantId_idx" ON "maintenance_logs"("tenantId");

-- CreateIndex
CREATE INDEX "stock_transactions_tenantId_idx" ON "stock_transactions"("tenantId");

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_units" ADD CONSTRAINT "activity_units_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waiting_queue" ADD CONSTRAINT "waiting_queue_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waiting_queue" ADD CONSTRAINT "waiting_queue_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_categories" ADD CONSTRAINT "menu_categories_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_orders" ADD CONSTRAINT "food_orders_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_orders" ADD CONSTRAINT "food_orders_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_order_items" ADD CONSTRAINT "food_order_items_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_assignments" ADD CONSTRAINT "equipment_assignments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_logs" ADD CONSTRAINT "maintenance_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transactions" ADD CONSTRAINT "stock_transactions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
