-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "QCAuditEventType" ADD VALUE 'ISSUE_RELEASED';
ALTER TYPE "QCAuditEventType" ADD VALUE 'ISSUE_RELEASE_REVERSED';

-- DropForeignKey
ALTER TABLE "item_stock_disposal_lines" DROP CONSTRAINT "item_stock_disposal_lines_disposal_id_fkey";

-- AlterTable
ALTER TABLE "item_stock_disposals" ADD COLUMN     "item_type" "ItemType" NOT NULL DEFAULT 'FG';

-- AlterTable
ALTER TABLE "qc_issue_items" ADD COLUMN     "released_qty" DECIMAL(18,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "qc_issue_releases" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "issue_id" UUID NOT NULL,
    "issue_item_id" UUID NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "posting_group_id" UUID NOT NULL,
    "occurred_on" DATE NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "created_by_id" VARCHAR(36) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reversed_by" VARCHAR(100),
    "reversed_by_id" VARCHAR(36),
    "reversed_at" TIMESTAMP(3),
    "reverse_reason" VARCHAR(500),
    "reverse_posting_group_id" UUID,

    CONSTRAINT "qc_issue_releases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "qc_issue_releases_slug_key" ON "qc_issue_releases"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "qc_issue_releases_posting_group_id_key" ON "qc_issue_releases"("posting_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_issue_releases_reverse_posting_group_id_key" ON "qc_issue_releases"("reverse_posting_group_id");

-- CreateIndex
CREATE INDEX "qc_issue_releases_issue_item_id_idx" ON "qc_issue_releases"("issue_item_id");

-- CreateIndex
CREATE INDEX "qc_issue_releases_issue_id_created_at_idx" ON "qc_issue_releases"("issue_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_disposals_id_item_type_key" ON "item_stock_disposals"("id", "item_type");

-- AddForeignKey
ALTER TABLE "qc_issue_releases" ADD CONSTRAINT "qc_issue_releases_issue_item_fkey" FOREIGN KEY ("issue_item_id", "issue_id") REFERENCES "qc_issue_items"("id", "issue_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_stock_disposal_lines" ADD CONSTRAINT "item_stock_disposal_lines_disposal_id_item_type_fkey" FOREIGN KEY ("disposal_id", "item_type") REFERENCES "item_stock_disposals"("id", "item_type") ON DELETE CASCADE ON UPDATE CASCADE;

-- ===== Hand-written part of M3 20261215120000_qc_warehouse_reject_flows (po-qc-items data.md, S4-2 P4) =====
-- Append after the generated part. Data-preserving: new CHECKs and three CHECK swaps only; no UPDATE.
-- Existing rows get the column defaults (item_stock_disposals.item_type 'FG', qc_issue_items.released_qty 0),
-- and qc_issue_items_quantity_check already keeps returned_qty >= 0, so each CHECK passes on existing data.

-- Release limit (data.md Goods issue, release, and audit columns; BR48). Also refuses a return reversal below released_qty.
ALTER TABLE "qc_issue_items" ADD CONSTRAINT "qc_issue_items_release_check"
    CHECK ("released_qty" >= 0 AND "released_qty" <= "returned_qty");

-- Release rows (data.md Goods issue, release, and audit columns; BR48). The table is new and empty.
ALTER TABLE "qc_issue_releases" ADD CONSTRAINT "qc_issue_releases_qty_check"
    CHECK ("qty" > 0);
ALTER TABLE "qc_issue_releases" ADD CONSTRAINT "qc_issue_releases_reason_check"
    CHECK (length(btrim("reason")) > 0);
ALTER TABLE "qc_issue_releases" ADD CONSTRAINT "qc_issue_releases_reversal_check"
    CHECK (num_nulls("reversed_by", "reversed_by_id", "reversed_at", "reverse_reason", "reverse_posting_group_id") IN (0, 5));

-- Disposal lines (data.md Disposal of RM items at the QC Warehouse; BR47).
-- The composite FK (disposal_id, item_type) of the generated part pins the line type, so the FG-only CHECK goes.
ALTER TABLE "item_stock_disposal_lines" DROP CONSTRAINT "item_stock_dpl_item_type_check";
ALTER TABLE "item_stock_disposal_lines" DROP CONSTRAINT "item_stock_dpl_qty_check";
ALTER TABLE "item_stock_disposal_lines" ADD CONSTRAINT "item_stock_dpl_qty_check"
    CHECK ("qty" > 0 AND ("item_type" = 'RM' OR "qty" = trunc("qty")));
ALTER TABLE "item_stock_disposal_lines" DROP CONSTRAINT "item_stock_dpl_reserved_check";
ALTER TABLE "item_stock_disposal_lines" ADD CONSTRAINT "item_stock_dpl_reserved_check"
    CHECK ("reserved_qty" >= 0 AND "reserved_qty" <= "qty" AND ("item_type" = 'RM' OR "reserved_qty" = trunc("reserved_qty")));
