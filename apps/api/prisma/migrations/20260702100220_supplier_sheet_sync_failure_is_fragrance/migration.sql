-- AlterTable
ALTER TABLE "supplier_sheet_sync_failures" ADD COLUMN     "is_fragrance" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "supplier_sheet_sync_failures_is_fragrance_resolved_at_idx" ON "supplier_sheet_sync_failures"("is_fragrance", "resolved_at");
