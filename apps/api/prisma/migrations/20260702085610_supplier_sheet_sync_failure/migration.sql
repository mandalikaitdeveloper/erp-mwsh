-- CreateTable
CREATE TABLE "supplier_sheet_sync_failures" (
    "id" SERIAL NOT NULL,
    "supplier_id" INTEGER NOT NULL,
    "action" VARCHAR(16) NOT NULL,
    "error_message" VARCHAR(4000) NOT NULL,
    "attempt_count" INTEGER NOT NULL,
    "last_attempted_at" TIMESTAMP(3) NOT NULL,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_sheet_sync_failures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "supplier_sheet_sync_failures_supplier_id_idx" ON "supplier_sheet_sync_failures"("supplier_id");

-- CreateIndex
CREATE INDEX "supplier_sheet_sync_failures_resolved_at_idx" ON "supplier_sheet_sync_failures"("resolved_at");

-- CreateIndex
CREATE INDEX "supplier_sheet_sync_failures_supplier_id_resolved_at_idx" ON "supplier_sheet_sync_failures"("supplier_id", "resolved_at");
