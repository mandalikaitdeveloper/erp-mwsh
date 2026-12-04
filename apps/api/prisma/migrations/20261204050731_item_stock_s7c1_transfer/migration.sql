-- CreateEnum
CREATE TYPE "StockDomain" AS ENUM ('LEGACY', 'ITEM');

-- DropForeignKey
ALTER TABLE "stock_transfer_items" DROP CONSTRAINT "stock_transfer_items_transfer_id_fkey";

-- AlterTable
ALTER TABLE "item_stock_balances" ADD COLUMN     "reserved_qty" DECIMAL(18,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "item_stock_movements" ADD COLUMN     "stock_transfer_id" UUID;

-- AlterTable
ALTER TABLE "stock_transfer_events" ADD COLUMN     "details" JSONB;

-- AlterTable
ALTER TABLE "stock_transfer_items" ADD COLUMN     "item_id" TEXT,
ADD COLUMN     "item_type" "ItemType",
ADD COLUMN     "reserved_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "stock_domain" "StockDomain" NOT NULL DEFAULT 'LEGACY';

-- AlterTable
ALTER TABLE "stock_transfers" ADD COLUMN     "stock_domain" "StockDomain" NOT NULL DEFAULT 'LEGACY';

-- CreateIndex
CREATE INDEX "item_stock_movements_stock_transfer_id_idx" ON "item_stock_movements"("stock_transfer_id");

-- CreateIndex
CREATE INDEX "stock_transfer_items_item_id_idx" ON "stock_transfer_items"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_items_transfer_id_item_id_stock_condition_key" ON "stock_transfer_items"("transfer_id", "item_id", "stock_condition");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_id_stock_domain_key" ON "stock_transfers"("id", "stock_domain");

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_transfer_id_stock_domain_fkey" FOREIGN KEY ("transfer_id", "stock_domain") REFERENCES "stock_transfers"("id", "stock_domain") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_stock_transfer_id_fkey" FOREIGN KEY ("stock_transfer_id") REFERENCES "stock_transfers"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;



-- Hand-written SQL (D13). Prisma cannot express CHECK constraints.
-- The three partial indexes of earlier migrations stay: the generated DROP INDEX lines were removed by hand (L014).

-- transfer data.md → S7c1, "Item lines": CHECK stock_transfer_items_identity_check replaces stock_transfer_items_entity_check (L261).
-- LEGACY: item_id and item_type are null, and exactly one of rm_id and fg_id is set. ITEM: item_id and item_type are set, rm_id and fg_id are null.
ALTER TABLE "stock_transfer_items" DROP CONSTRAINT "stock_transfer_items_entity_check";
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_identity_check" CHECK (
    ("stock_domain" = 'LEGACY' AND "item_id" IS NULL AND "item_type" IS NULL AND ("rm_id" IS NULL) <> ("fg_id" IS NULL))
    OR ("stock_domain" = 'ITEM' AND "item_id" IS NOT NULL AND "item_type" IS NOT NULL AND "rm_id" IS NULL AND "fg_id" IS NULL));

-- transfer data.md → S7c1, "Item lines": reserved_qty >= 0, and reserved_qty = 0 for LEGACY.
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_reserved_check" CHECK (
    "reserved_qty" >= 0 AND ("stock_domain" = 'ITEM' OR "reserved_qty" = 0));

-- transfer data.md → S7c1, "Item lines": an ITEM line has stock_condition = 'GOOD'. Follow-up 3 removes this CHECK.
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_item_good_check" CHECK (
    "stock_domain" <> 'ITEM' OR "stock_condition" = 'GOOD');

-- transfer data.md → S7c1, "Item lines": FG reservation is a whole number, as the S7a FG checks.
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_reserved_fg_whole_check" CHECK (
    "item_type" IS DISTINCT FROM 'FG' OR "reserved_qty" = trunc("reserved_qty"));

-- transfer data.md → S7c1, "Links from other tables": a movement names a transfer or a condition document, never both.
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_transfer_document_check" CHECK (
    "condition_document_id" IS NULL OR "stock_transfer_id" IS NULL);

-- item-stock data.md → S7c1, "reservations on item stock": reserved_qty is not negative.
ALTER TABLE "item_stock_balances" ADD CONSTRAINT "item_stock_balances_reserved_qty_check" CHECK ("reserved_qty" >= 0);

-- item-stock data.md → S7c1: only GOOD holds a reservation. No CHECK reserved_qty <= qty (ADR 0025 D1 lets S7c2 leave a shortage).
ALTER TABLE "item_stock_balances" ADD CONSTRAINT "item_stock_balances_reserved_good_check" CHECK ("stock_condition" = 'GOOD' OR "reserved_qty" = 0);

-- item-stock data.md → S7c1: an FG reservation is a whole number.
ALTER TABLE "item_stock_balances" ADD CONSTRAINT "item_stock_balances_reserved_fg_whole_check" CHECK ("item_type" = 'RM' OR "reserved_qty" = trunc("reserved_qty"));
