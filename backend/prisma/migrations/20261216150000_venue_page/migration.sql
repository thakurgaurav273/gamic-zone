-- Public venue page: profile fields on branches, specs and game lists on activities, venue photos. Additive only.
-- Rollback: prisma/sql/rollback/20261216150000_venue_page.sql

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "about" TEXT,
ADD COLUMN     "amenities" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "email" TEXT,
ADD COLUMN     "faq" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "hours" JSONB,
ADD COLUMN     "instagram" VARCHAR(60),
ADD COLUMN     "mapUrl" TEXT,
ADD COLUMN     "phone" VARCHAR(20),
ADD COLUMN     "rules" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "whatsapp" VARCHAR(20);

-- AlterTable
ALTER TABLE "activities" ADD COLUMN     "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "games" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "venue_photos" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "mime" VARCHAR(20) NOT NULL,
    "data" BYTEA NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "bytes" INTEGER NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "caption" VARCHAR(120),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "venue_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "venue_photos_tenantId_idx" ON "venue_photos"("tenantId");

-- CreateIndex
CREATE INDEX "venue_photos_branchId_position_idx" ON "venue_photos"("branchId", "position");

-- AddForeignKey
ALTER TABLE "venue_photos" ADD CONSTRAINT "venue_photos_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venue_photos" ADD CONSTRAINT "venue_photos_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
