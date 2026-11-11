-- CreateEnum
CREATE TYPE "RMWorkOrderSource" AS ENUM ('GENERAL', 'PRODEV', 'DISCONTINUE');

-- AlterTable: Work Order source (D1, N2)
ALTER TABLE "rm_work_orders" ADD COLUMN     "source" "RMWorkOrderSource" NOT NULL DEFAULT 'GENERAL';

-- Backfill (D1, N2): an existing Prodev Work Order becomes PRODEV; every other row keeps GENERAL.
UPDATE "rm_work_orders" SET "source" = 'PRODEV' WHERE "prodev_projection_id" IS NOT NULL;

-- AddCheck (D1): only a PRODEV Work Order carries a Projection.
ALTER TABLE "rm_work_orders" ADD CONSTRAINT "rm_work_orders_source_projection_check"
  CHECK (("source" = 'PRODEV') = ("prodev_projection_id" IS NOT NULL));

-- DropIndex (N2): the old uniques drop after the backfill, right before the source-scoped ones.
DROP INDEX "rm_work_orders_general_period_key";

-- DropIndex
DROP INDEX "rm_work_orders_prodev_period_key";

-- CreateIndex
CREATE UNIQUE INDEX "rm_work_orders_general_period_key" ON "rm_work_orders"("rm_id", "month", "year") WHERE (source = 'GENERAL');

-- CreateIndex
CREATE UNIQUE INDEX "rm_work_orders_discontinue_period_key" ON "rm_work_orders"("rm_id", "month", "year") WHERE (source = 'DISCONTINUE');

-- CreateIndex
CREATE UNIQUE INDEX "rm_work_orders_prodev_period_key" ON "rm_work_orders"("rm_id", "month", "year", "prodev_projection_id") WHERE (source = 'PRODEV');

-- CreateTable: Discontinue anchor (D2)
CREATE TABLE "discontinue_anchors" (
    "id" TEXT NOT NULL,
    "fg_id" VARCHAR(36) NOT NULL,
    "month" SMALLINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "anchor_rm_id" VARCHAR(36) NOT NULL,
    "quantity" DECIMAL(24,8) NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "discontinue_anchors_pkey" PRIMARY KEY ("id")
);

-- AddCheck (D2, BR4, N10): the anchor quantity fits the request bound and has at most 6 decimals.
ALTER TABLE "discontinue_anchors" ADD CONSTRAINT "discontinue_anchors_quantity_check"
  CHECK ("quantity" > 0 AND "quantity" <= 999999999 AND "quantity" = round("quantity", 6));

-- CreateTable
CREATE TABLE "discontinue_work_order_batches" (
    "id" TEXT NOT NULL,
    "month" SMALLINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "idempotency_scope" VARCHAR(100) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "result" JSONB NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discontinue_work_order_batches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "discontinue_anchors_year_month_idx" ON "discontinue_anchors"("year", "month");

-- CreateIndex
CREATE INDEX "discontinue_anchors_anchor_rm_id_idx" ON "discontinue_anchors"("anchor_rm_id");

-- CreateIndex
CREATE UNIQUE INDEX "discontinue_anchors_fg_id_month_year_key" ON "discontinue_anchors"("fg_id", "month", "year");

-- CreateIndex
CREATE UNIQUE INDEX "discontinue_work_order_batches_idempotency_scope_idempotenc_key" ON "discontinue_work_order_batches"("idempotency_scope", "idempotency_key");

-- AddForeignKey
ALTER TABLE "discontinue_anchors" ADD CONSTRAINT "discontinue_anchors_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_goods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discontinue_anchors" ADD CONSTRAINT "discontinue_anchors_anchor_rm_id_fkey" FOREIGN KEY ("anchor_rm_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
