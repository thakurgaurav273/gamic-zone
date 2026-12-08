-- Rollback for migration 20261208170000_tenancy_foundation.
-- Safe while nothing else references these tables (true until Phase 1 step 2 adds tenantId to business tables).
-- Take a backup first. Then:
--   psql "$DATABASE_URL" -f prisma/sql/rollback/20261208170000_tenancy_foundation.sql
-- and revert the schema.prisma change + delete the migration folder, or the next start re-applies it.
BEGIN;
DROP TABLE IF EXISTS "tenant_domains";
DROP TABLE IF EXISTS "memberships";
DROP TABLE IF EXISTS "zones";
DROP TABLE IF EXISTS "branches";
DROP TABLE IF EXISTS "tenants";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261208170000_tenancy_foundation';
COMMIT;
