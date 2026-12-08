-- Phase 1, step 3: backfill tenantId/branchId to the adopted tenant ("a3-house", branch "main").
-- Idempotent (only fills NULLs). No-op when that tenant doesn't exist (fresh database: the seed stamps rows).
-- Rollback: nothing to undo structurally; step 2's rollback drops the columns.

UPDATE "activities" SET "tenantId" = t."id", "branchId" = COALESCE("activities"."branchId", b."id")
FROM "tenants" t JOIN "branches" b ON b."tenantId" = t."id" AND b."slug" = 'main'
WHERE t."slug" = 'a3-house' AND "activities"."tenantId" IS NULL;

UPDATE "activity_units" SET "tenantId" = t."id"
FROM "tenants" t
WHERE t."slug" = 'a3-house' AND "activity_units"."tenantId" IS NULL;

UPDATE "reservations" SET "tenantId" = t."id", "branchId" = COALESCE("reservations"."branchId", b."id")
FROM "tenants" t JOIN "branches" b ON b."tenantId" = t."id" AND b."slug" = 'main'
WHERE t."slug" = 'a3-house' AND "reservations"."tenantId" IS NULL;

UPDATE "waiting_queue" SET "tenantId" = t."id", "branchId" = COALESCE("waiting_queue"."branchId", b."id")
FROM "tenants" t JOIN "branches" b ON b."tenantId" = t."id" AND b."slug" = 'main'
WHERE t."slug" = 'a3-house' AND "waiting_queue"."tenantId" IS NULL;

UPDATE "sessions" SET "tenantId" = t."id", "branchId" = COALESCE("sessions"."branchId", b."id")
FROM "tenants" t JOIN "branches" b ON b."tenantId" = t."id" AND b."slug" = 'main'
WHERE t."slug" = 'a3-house' AND "sessions"."tenantId" IS NULL;

UPDATE "menu_categories" SET "tenantId" = t."id"
FROM "tenants" t
WHERE t."slug" = 'a3-house' AND "menu_categories"."tenantId" IS NULL;

UPDATE "menu_items" SET "tenantId" = t."id"
FROM "tenants" t
WHERE t."slug" = 'a3-house' AND "menu_items"."tenantId" IS NULL;

UPDATE "food_orders" SET "tenantId" = t."id", "branchId" = COALESCE("food_orders"."branchId", b."id")
FROM "tenants" t JOIN "branches" b ON b."tenantId" = t."id" AND b."slug" = 'main'
WHERE t."slug" = 'a3-house' AND "food_orders"."tenantId" IS NULL;

UPDATE "food_order_items" SET "tenantId" = t."id"
FROM "tenants" t
WHERE t."slug" = 'a3-house' AND "food_order_items"."tenantId" IS NULL;

UPDATE "payment_events" SET "tenantId" = t."id"
FROM "tenants" t
WHERE t."slug" = 'a3-house' AND "payment_events"."tenantId" IS NULL;

UPDATE "inventory_categories" SET "tenantId" = t."id"
FROM "tenants" t
WHERE t."slug" = 'a3-house' AND "inventory_categories"."tenantId" IS NULL;

UPDATE "inventory_items" SET "tenantId" = t."id", "branchId" = COALESCE("inventory_items"."branchId", b."id")
FROM "tenants" t JOIN "branches" b ON b."tenantId" = t."id" AND b."slug" = 'main'
WHERE t."slug" = 'a3-house' AND "inventory_items"."tenantId" IS NULL;

UPDATE "equipment_assignments" SET "tenantId" = t."id"
FROM "tenants" t
WHERE t."slug" = 'a3-house' AND "equipment_assignments"."tenantId" IS NULL;

UPDATE "maintenance_logs" SET "tenantId" = t."id"
FROM "tenants" t
WHERE t."slug" = 'a3-house' AND "maintenance_logs"."tenantId" IS NULL;

UPDATE "stock_transactions" SET "tenantId" = t."id"
FROM "tenants" t
WHERE t."slug" = 'a3-house' AND "stock_transactions"."tenantId" IS NULL;
