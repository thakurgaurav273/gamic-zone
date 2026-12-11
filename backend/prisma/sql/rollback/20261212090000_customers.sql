-- Rollback for 20261212090000_customers
DROP TABLE IF EXISTS "customers";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261212090000_customers';
