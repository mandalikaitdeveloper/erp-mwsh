-- CreateEnum
CREATE TYPE "PurchaseApprovalCorrectionOutcome" AS ENUM ('APPLIED', 'CHANGED', 'UNCHANGED', 'REMOVED');

-- AlterTable: anchored corrections + frozen outcome; per-row note becomes optional
ALTER TABLE "purchase_approval_corrections" ADD COLUMN     "anchor_rm_id" VARCHAR(36),
ADD COLUMN     "anchor_sort_order" INTEGER,
ADD COLUMN     "outcome" "PurchaseApprovalCorrectionOutcome",
ADD COLUMN     "outcome_value" JSONB,
ALTER COLUMN "reason" DROP NOT NULL;

-- AlterTable: line snapshots stay nullable so the API still running during `migrate deploy` keeps writing drafts
ALTER TABLE "purchase_order_items" ADD COLUMN     "line_total" DECIMAL(18,2),
ADD COLUMN     "line_total_idr" DECIMAL(18,2),
ADD COLUMN     "unit_price_idr" DECIMAL(18,2);

-- AlterTable
ALTER TABLE "purchase_orders" ADD COLUMN     "exchange_rate_history_id" TEXT;

-- CreateIndex
CREATE INDEX "purchase_approval_corrections_anchor_rm_id_idx" ON "purchase_approval_corrections"("anchor_rm_id");

-- CreateIndex
CREATE INDEX "purchase_orders_exchange_rate_history_id_idx" ON "purchase_orders"("exchange_rate_history_id");

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_exchange_rate_history_id_fkey" FOREIGN KEY ("exchange_rate_history_id") REFERENCES "exchange_rate_history"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_approval_corrections" ADD CONSTRAINT "purchase_approval_corrections_anchor_rm_id_fkey" FOREIGN KEY ("anchor_rm_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill line snapshots for existing rows (unqualified names: the migration test redirects search_path)
-- backfill:start
UPDATE "purchase_order_items" AS item
SET "unit_price_idr" = ROUND(item."unit_price" * po."exchange_rate", 2),
    "line_total"     = ROUND(item."ordered_qty" * item."unit_price", 2),
    "line_total_idr" = ROUND(ROUND(item."ordered_qty" * item."unit_price", 2) * po."exchange_rate", 2)
FROM "purchase_orders" AS po
WHERE po."id" = item."po_id" AND item."line_total" IS NULL;
-- backfill:end
