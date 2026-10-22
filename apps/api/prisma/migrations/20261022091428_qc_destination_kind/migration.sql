-- CreateEnum
CREATE TYPE "QCDestinationKind" AS ENUM ('RM', 'FG');

-- AlterTable
ALTER TABLE "qc_handover_items" ADD COLUMN     "fg_id" TEXT;

-- AlterTable
ALTER TABLE "qc_handovers" ADD COLUMN     "destination_kind" "QCDestinationKind" NOT NULL DEFAULT 'RM';

-- AlterTable
ALTER TABLE "qc_incomings" ADD COLUMN     "destination_kind" "QCDestinationKind" NOT NULL DEFAULT 'RM';

-- CreateIndex
CREATE INDEX "qc_handover_items_fg_id_idx" ON "qc_handover_items"("fg_id");

-- AddForeignKey
ALTER TABLE "qc_handover_items" ADD CONSTRAINT "qc_handover_items_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_goods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

