-- CreateTable
CREATE TABLE "raw_material_sheet_sync_failures" (
    "id" SERIAL NOT NULL,
    "raw_material_id" VARCHAR(36) NOT NULL,
    "action" VARCHAR(16) NOT NULL,
    "error_message" VARCHAR(4000) NOT NULL,
    "attempt_count" INTEGER NOT NULL,
    "last_attempted_at" TIMESTAMP(3) NOT NULL,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_material_sheet_sync_failures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "raw_material_sheet_sync_failures_raw_material_id_idx" ON "raw_material_sheet_sync_failures"("raw_material_id");

-- CreateIndex
CREATE INDEX "raw_material_sheet_sync_failures_resolved_at_idx" ON "raw_material_sheet_sync_failures"("resolved_at");

-- CreateIndex
CREATE INDEX "raw_material_sheet_sync_failures_raw_material_id_resolved_a_idx" ON "raw_material_sheet_sync_failures"("raw_material_id", "resolved_at");
