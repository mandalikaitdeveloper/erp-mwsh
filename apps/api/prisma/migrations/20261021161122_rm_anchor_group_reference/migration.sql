-- AlterTable
ALTER TABLE "rm_anchor_groups" ADD COLUMN     "minimum_order_packs" INTEGER,
ADD COLUMN     "reference_packs" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "reference_stock_quantity" DECIMAL(24,9) NOT NULL DEFAULT 1;

-- Backfill: keep the stored per-sheet conversion exact. One pack reference = units_per_pack sheets.
UPDATE "rm_anchor_groups"
SET "reference_packs" = 1,
    "reference_stock_quantity" = "stock_per_anchor_unit" * "units_per_pack";

-- AddCheck
ALTER TABLE "rm_anchor_groups"
  ADD CONSTRAINT "rm_anchor_groups_reference_packs_check"
    CHECK ("reference_packs" >= 1 AND "reference_packs" <= 100000),
  ADD CONSTRAINT "rm_anchor_groups_reference_stock_quantity_check"
    CHECK ("reference_stock_quantity" > 0 AND "reference_stock_quantity" <= 100000000000),
  ADD CONSTRAINT "rm_anchor_groups_minimum_order_packs_check"
    CHECK ("minimum_order_packs" IS NULL OR ("minimum_order_packs" >= 1 AND "minimum_order_packs" <= 100000));
