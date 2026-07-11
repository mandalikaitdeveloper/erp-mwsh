-- CreateTable
CREATE TABLE "fg_sheet_sync_failures" (
    "id" SERIAL NOT NULL,
    "fg_id" VARCHAR(36) NOT NULL,
    "action" VARCHAR(16) NOT NULL,
    "error_message" VARCHAR(4000) NOT NULL,
    "attempt_count" INTEGER NOT NULL,
    "last_attempted_at" TIMESTAMP(3) NOT NULL,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fg_sheet_sync_failures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fg_sheet_sync_failures_fg_id_idx" ON "fg_sheet_sync_failures"("fg_id");

-- CreateIndex
CREATE INDEX "fg_sheet_sync_failures_resolved_at_idx" ON "fg_sheet_sync_failures"("resolved_at");

-- CreateIndex
CREATE INDEX "fg_sheet_sync_failures_fg_id_resolved_at_idx" ON "fg_sheet_sync_failures"("fg_id", "resolved_at");
