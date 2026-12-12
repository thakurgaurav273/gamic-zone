-- Customer sign-in by email, and bookings linked to the signed-in customer. Additive only.
-- Rollback: prisma/sql/rollback/20261212160000_customer_email.sql

-- Customers: phone becomes optional (email-only accounts), email added.
ALTER TABLE "customers" ALTER COLUMN "phone" DROP NOT NULL;
ALTER TABLE "customers" ADD COLUMN "phoneVerifiedAt" TIMESTAMP(3);
ALTER TABLE "customers" ADD COLUMN "email" TEXT;
-- Everyone so far signed in with a phone code.
UPDATE "customers" SET "phoneVerifiedAt" = COALESCE("lastLoginAt", "createdAt") WHERE "phone" IS NOT NULL;
CREATE UNIQUE INDEX "customers_tenantId_email_key" ON "customers"("tenantId", "email");

-- Bookings remember who was signed in when they were made.
ALTER TABLE "reservations" ADD COLUMN "customerEmail" TEXT;
ALTER TABLE "reservations" ADD COLUMN "customerId" UUID;
ALTER TABLE "sessions" ADD COLUMN "customerId" UUID;
ALTER TABLE "food_orders" ADD COLUMN "customerId" UUID;

CREATE INDEX "reservations_customerId_idx" ON "reservations"("customerId");
CREATE INDEX "sessions_customerId_idx" ON "sessions"("customerId");
CREATE INDEX "food_orders_customerId_idx" ON "food_orders"("customerId");

ALTER TABLE "reservations" ADD CONSTRAINT "reservations_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "food_orders" ADD CONSTRAINT "food_orders_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
