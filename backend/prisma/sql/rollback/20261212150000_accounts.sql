-- Rollback for 20261212150000_accounts
DROP TABLE IF EXISTS "auth_tokens";
ALTER TABLE "users" DROP COLUMN IF EXISTS "pendingEmail";
ALTER TABLE "users" DROP COLUMN IF EXISTS "passwordChangedAt";
ALTER TABLE "users" DROP COLUMN IF EXISTS "emailVerifiedAt";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261212150000_accounts';
