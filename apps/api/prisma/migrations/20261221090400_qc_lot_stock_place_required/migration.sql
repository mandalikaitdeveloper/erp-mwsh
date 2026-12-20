-- The place of every lot is required (docs/modules/qc/lot-release/data.md -> Migrations, step 3). No row is removed. The fill
-- touches only lots that an older build created after 20261216094251_qc_lot_quality; its rule is the rule of that migration.
UPDATE "qc_lots" AS lot
SET "stock_place" = CASE WHEN incoming."coverage_rule" = 'DIRECT' THEN 'DESTINATION' ELSE 'QC_WAREHOUSE' END::"QCLotStockPlace"
FROM "qc_incomings" AS incoming
WHERE incoming."id" = lot."incoming_id" AND lot."stock_place" IS NULL;

-- AlterTable
ALTER TABLE "qc_lots" ALTER COLUMN "stock_place" SET NOT NULL;
