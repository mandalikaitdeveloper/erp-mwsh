-- DropForeignKey
ALTER TABLE "qc_handover_items" DROP CONSTRAINT "qc_handover_items_lot_warehouses_fkey";

-- DropForeignKey
ALTER TABLE "qc_lots" DROP CONSTRAINT "qc_lots_incoming_warehouses_fkey";

-- AlterTable
ALTER TABLE "qc_incomings" ALTER COLUMN "destination_warehouse_id" DROP NOT NULL,
ALTER COLUMN "destination_kind" DROP NOT NULL,
ALTER COLUMN "destination_kind" DROP DEFAULT;

-- AlterTable
ALTER TABLE "qc_lots" ALTER COLUMN "destination_warehouse_id" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "qc_incomings_id_qc_warehouse_id_key" ON "qc_incomings"("id", "qc_warehouse_id");

-- AddForeignKey
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_incoming_warehouses_fkey" FOREIGN KEY ("incoming_id", "qc_warehouse_id") REFERENCES "qc_incomings"("id", "qc_warehouse_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_handover_items" ADD CONSTRAINT "qc_handover_items_lot_warehouses_fkey" FOREIGN KEY ("lot_id", "source_warehouse_id") REFERENCES "qc_lots"("id", "qc_warehouse_id") ON DELETE RESTRICT ON UPDATE CASCADE;

