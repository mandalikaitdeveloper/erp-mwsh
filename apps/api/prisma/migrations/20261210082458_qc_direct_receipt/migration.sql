-- AlterEnum
ALTER TYPE "QCIncomingCoverageRule" ADD VALUE 'DIRECT';

-- AlterTable
ALTER TABLE "qc_incoming_items" ADD COLUMN     "destination_kind" "QCDestinationKind",
ADD COLUMN     "destination_warehouse_id" VARCHAR(255);

-- CreateIndex
CREATE INDEX "qc_incoming_items_destination_warehouse_id_idx" ON "qc_incoming_items"("destination_warehouse_id");

-- AddForeignKey
ALTER TABLE "qc_incoming_items" ADD CONSTRAINT "qc_incoming_items_destination_warehouse_id_fkey" FOREIGN KEY ("destination_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheck: both destination columns are null (old rows) or both set. No row update.
ALTER TABLE "qc_incoming_items" ADD CONSTRAINT "qc_incoming_items_destination_pair_check" CHECK (("destination_warehouse_id" IS NULL) = ("destination_kind" IS NULL));
