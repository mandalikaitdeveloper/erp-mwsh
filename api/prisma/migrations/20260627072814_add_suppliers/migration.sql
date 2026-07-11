-- CreateEnum
CREATE TYPE "SupplierSource" AS ENUM ('LOCAL', 'IMPORT');

-- CreateEnum
CREATE TYPE "SupplierCurrency" AS ENUM ('IDR', 'USD', 'CNY', 'EUR');

-- CreateTable
CREATE TABLE "suppliers" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "slug" TEXT NOT NULL,
    "addresses" TEXT NOT NULL,
    "country" VARCHAR(100),
    "phone" VARCHAR(20),
    "source" "SupplierSource" NOT NULL DEFAULT 'LOCAL',
    "currency" "SupplierCurrency" NOT NULL DEFAULT 'IDR',
    "updated_by" TEXT,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_slug_key" ON "suppliers"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_phone_key" ON "suppliers"("phone");

-- CreateIndex
CREATE INDEX "suppliers_name_idx" ON "suppliers"("name");

-- CreateIndex
CREATE INDEX "suppliers_country_idx" ON "suppliers"("country");

-- CreateIndex
CREATE INDEX "suppliers_updated_at_idx" ON "suppliers"("updated_at");

-- CreateIndex
CREATE INDEX "suppliers_created_at_idx" ON "suppliers"("created_at");

-- CreateIndex
CREATE INDEX "suppliers_deleted_at_idx" ON "suppliers"("deleted_at");

-- CreateIndex
CREATE INDEX "suppliers_source_idx" ON "suppliers"("source");

-- CreateIndex
CREATE INDEX "suppliers_deleted_at_updated_at_idx" ON "suppliers"("deleted_at", "updated_at");

-- CreateIndex
CREATE INDEX "suppliers_deleted_at_name_idx" ON "suppliers"("deleted_at", "name");

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "suppliers_name_trgm" ON "suppliers" USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "suppliers_country_trgm" ON "suppliers" USING GIN (country gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "suppliers_phone_trgm" ON "suppliers" USING GIN (phone gin_trgm_ops);
