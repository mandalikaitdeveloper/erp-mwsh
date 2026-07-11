-- AlterTable
ALTER TABLE "suppliers" ADD COLUMN     "is_fragrance" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "suppliers_is_fragrance_idx" ON "suppliers"("is_fragrance");

-- CreateIndex
CREATE INDEX "suppliers_is_fragrance_deleted_at_idx" ON "suppliers"("is_fragrance", "deleted_at");

-- CreateIndex
CREATE INDEX "suppliers_is_fragrance_deleted_at_updated_at_idx" ON "suppliers"("is_fragrance", "deleted_at", "updated_at");

-- CreateIndex
CREATE INDEX "suppliers_is_fragrance_deleted_at_name_idx" ON "suppliers"("is_fragrance", "deleted_at", "name");

-- CreateIndex
CREATE INDEX "suppliers_is_fragrance_deleted_at_country_idx" ON "suppliers"("is_fragrance", "deleted_at", "country");

-- CreateIndex
CREATE INDEX "suppliers_is_fragrance_deleted_at_created_at_idx" ON "suppliers"("is_fragrance", "deleted_at", "created_at");
