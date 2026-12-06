-- AlterTable
ALTER TABLE "item_stock_balances" ADD COLUMN     "outlet_id" TEXT;

-- AlterTable
ALTER TABLE "item_stock_condition_documents" ADD COLUMN     "outlet_id" TEXT;

-- AlterTable
ALTER TABLE "item_stock_movements" ADD COLUMN     "outlet_id" TEXT;

-- AlterTable
ALTER TABLE "stock_transfers" ADD COLUMN     "destination_outlet_id" TEXT,
ADD COLUMN     "source_outlet_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_balances_item_id_outlet_id_stock_condition_key" ON "item_stock_balances"("item_id", "outlet_id", "stock_condition");

-- CreateIndex
CREATE INDEX "item_stock_condition_documents_outlet_id_created_at_idx" ON "item_stock_condition_documents"("outlet_id", "created_at");

-- CreateIndex
CREATE INDEX "item_stock_movements_item_id_outlet_id_stock_condition_crea_idx" ON "item_stock_movements"("item_id", "outlet_id", "stock_condition", "created_at", "id");

-- CreateIndex
CREATE INDEX "item_stock_movements_outlet_id_created_at_idx" ON "item_stock_movements"("outlet_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_movements_posting_group_id_item_id_outlet_id_sto_key" ON "item_stock_movements"("posting_group_id", "item_id", "outlet_id", "stock_condition");

-- CreateIndex
CREATE INDEX "stock_transfers_source_outlet_id_created_at_idx" ON "stock_transfers"("source_outlet_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_transfers_destination_outlet_id_created_at_idx" ON "stock_transfers"("destination_outlet_id", "created_at");

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_source_outlet_id_fkey" FOREIGN KEY ("source_outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_destination_outlet_id_fkey" FOREIGN KEY ("destination_outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_stock_balances" ADD CONSTRAINT "item_stock_balances_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_stock_condition_documents" ADD CONSTRAINT "item_stock_condition_documents_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Hand-written SQL: a role that holds the outlet FG stock read key also gets the outlet item stock read key (ADR 0028 D8).
-- No write key is granted. Idempotent: a role that already holds the new key is skipped.
UPDATE "roles" SET "permissions" = array_append("permissions", 'outlet:item-stock:read')
WHERE 'outlet:stock:read' = ANY("permissions") AND NOT 'outlet:item-stock:read' = ANY("permissions");
