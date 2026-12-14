-- S4-1 PO and QC on items: item key and line unit on the PO line, item key on the QC chain (ADR 0029).
--
-- Purpose: purchase_order_items, qc_incoming_items, and qc_lots each get a nullable item_id and item_type.
-- An item row is owned through (item_id, item_type) -> items (id, type). An old row keeps rm_id.
-- purchase_order_items also gets the line unit (unit_id) and the frozen line factor item_unit_ratio_n / _d (BR6, BR8).
-- The composite FKs of the chain carry the item from the PO line to the incoming item and to the lot (BR2).
--
-- Data-preserving (BR2, AC3): no PO or QC row is inserted, updated, or deleted, and no data is dropped.
-- Old rows keep their values; their new columns stay NULL, and they pass all CHECKs.
-- The one row write is the integration_clients.scopes step at the end (BR19).
--
-- Removed from the generated SQL: four DROP INDEX statements of hand-written partial indexes that schema.prisma
-- does not model (item_stock_sales_import_outlets_active_key, prqc_reject_replace_one_per_followup,
-- prqc_reject_replace_reversal_one_per_followup, stock_opnames_one_active_per_warehouse). This change keeps them (L014).
--
-- Hand-written CHECKs (D13): Prisma cannot declare them. The schema comments name them.
--   <t>_owner_check                                exactly one owner per row: rm_id or item_id.
--   <t>_item_pair_check                            item_id and item_type are set together or empty together.
--   purchase_order_items_item_unit_check           an item line has a unit and both ratio parts; an old row has none.
--   purchase_order_items_item_unit_ratio_check     the ratio parts are both NULL, or both positive whole numbers.

-- AlterTable
ALTER TABLE "purchase_order_items" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ADD COLUMN     "item_unit_ratio_d" DECIMAL,
ADD COLUMN     "item_unit_ratio_n" DECIMAL,
ADD COLUMN     "unit_id" INTEGER,
ALTER COLUMN "rm_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "qc_incoming_items" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "rm_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "qc_lots" ADD COLUMN     "item_id" VARCHAR(36),
ADD COLUMN     "item_type" "ItemType",
ALTER COLUMN "rm_id" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "purchase_order_items_item_id_po_id_idx" ON "purchase_order_items"("item_id", "po_id");

-- CreateIndex
CREATE INDEX "purchase_order_items_unit_id_idx" ON "purchase_order_items"("unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_items_po_id_item_id_unit_id_key" ON "purchase_order_items"("po_id", "item_id", "unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_items_id_po_id_item_id_key" ON "purchase_order_items"("id", "po_id", "item_id");

-- CreateIndex
CREATE INDEX "qc_incoming_items_item_id_idx" ON "qc_incoming_items"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_incoming_items_id_incoming_id_po_item_id_item_id_key" ON "qc_incoming_items"("id", "incoming_id", "po_item_id", "item_id");

-- CreateIndex
CREATE INDEX "qc_lots_qc_warehouse_id_item_id_idx" ON "qc_lots"("qc_warehouse_id", "item_id");

-- CreateIndex
CREATE INDEX "qc_lots_item_id_idx" ON "qc_lots"("item_id");

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_incoming_items" ADD CONSTRAINT "qc_incoming_items_po_item_item_fkey" FOREIGN KEY ("po_item_id", "po_id", "item_id") REFERENCES "purchase_order_items"("id", "po_id", "item_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_incoming_items" ADD CONSTRAINT "qc_incoming_items_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_incoming_item_item_fkey" FOREIGN KEY ("incoming_item_id", "incoming_id", "po_item_id", "item_id") REFERENCES "qc_incoming_items"("id", "incoming_id", "po_item_id", "item_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddCheck (hand-written, D13): purchase_order_items
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1);
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_item_unit_check" CHECK (("item_id" IS NULL) = ("unit_id" IS NULL) AND ("item_id" IS NULL) = ("item_unit_ratio_n" IS NULL) AND ("item_id" IS NULL) = ("item_unit_ratio_d" IS NULL));
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_item_unit_ratio_check" CHECK (("item_unit_ratio_n" IS NULL AND "item_unit_ratio_d" IS NULL) OR ("item_unit_ratio_n" > 0 AND "item_unit_ratio_d" > 0 AND "item_unit_ratio_n" = trunc("item_unit_ratio_n") AND "item_unit_ratio_d" = trunc("item_unit_ratio_d")));

-- AddCheck (hand-written, D13): qc_incoming_items
ALTER TABLE "qc_incoming_items" ADD CONSTRAINT "qc_incoming_items_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1);
ALTER TABLE "qc_incoming_items" ADD CONSTRAINT "qc_incoming_items_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));

-- AddCheck (hand-written, D13): qc_lots
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1);
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL));

-- Data step (BR19): remove the three integration purchase order read scopes from stored API keys.
-- The only row write of this migration. integration_clients.scopes is TEXT[] (20261015110000_integration_clients).
UPDATE "integration_clients"
SET "scopes" = array_remove(array_remove(array_remove("scopes",
        'integration:purchase-order:fragrance:read'::text),
        'integration:purchase-order:import:read'::text),
        'integration:purchase-order:local:read'::text)
WHERE "scopes" && ARRAY['integration:purchase-order:fragrance:read',
        'integration:purchase-order:import:read',
        'integration:purchase-order:local:read']::text[];

