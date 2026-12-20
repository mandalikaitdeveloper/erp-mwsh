-- Outcome of the QC checks (docs/modules/qc/final-decision/data.md -> Migrations). It removes no row. The default makes every
-- present count a Release, which is what it was.

-- CreateEnum
CREATE TYPE "QCCountOutcome" AS ENUM ('RECHECK', 'HOLD', 'RELEASED');

-- AlterTable
ALTER TABLE "qc_attachments" ADD COLUMN     "count_id" UUID;

-- AlterTable
ALTER TABLE "qc_counts" ADD COLUMN     "ba_number" VARCHAR(30),
ADD COLUMN     "outcome" "QCCountOutcome" NOT NULL DEFAULT 'RELEASED';

-- CreateIndex
CREATE INDEX "qc_attachments_count_id_deleted_at_idx" ON "qc_attachments"("count_id", "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "qc_counts_ba_number_key" ON "qc_counts"("ba_number");

-- AddForeignKey
ALTER TABLE "qc_attachments" ADD CONSTRAINT "qc_attachments_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "qc_counts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The rules below are in this file only. schema.prisma cannot express a CHECK (L261).
-- I1 (BR5-BR7): only a Release changes the quantity of the lot. qc_counts_posting_check then keeps the posting group empty.
ALTER TABLE "qc_counts" DROP CONSTRAINT "qc_counts_quantity_check";
ALTER TABLE "qc_counts" ADD CONSTRAINT "qc_counts_quantity_check" CHECK (
  "expected_qty" >= 0 AND "previous_qty" >= 0 AND "actual_qty" >= 0
  AND "delta_qty" = CASE WHEN "outcome" = 'RELEASED' THEN "actual_qty" - "previous_qty" ELSE 0 END
);
ALTER TABLE "qc_counts" ADD CONSTRAINT "qc_counts_outcome_check" CHECK (("outcome" = 'HOLD') = ("ba_number" IS NOT NULL));

-- I2 (BR12, BR14): Cek ulang and Release of the quality check move nothing. The final decision is DECIDED.
ALTER TABLE "qc_decisions" DROP CONSTRAINT "qc_decisions_quantity_check";
ALTER TABLE "qc_decisions" ADD CONSTRAINT "qc_decisions_quantity_check" CHECK (
  ("result" = 'DECIDED' AND "good_qty" >= 0 AND "reject_qty" >= 0 AND "good_qty" + "reject_qty" > 0
    AND "posting_group_id" IS NOT NULL AND "held_qty" IS NULL AND "ba_number" IS NULL)
  OR ("result" = 'HOLD' AND "good_qty" = 0 AND "reject_qty" = 0
    AND "posting_group_id" IS NULL AND "held_qty" IS NOT NULL AND "held_qty" > 0 AND "ba_number" IS NOT NULL)
  OR ("result" IN ('RECHECK', 'RELEASED') AND "good_qty" = 0 AND "reject_qty" = 0
    AND "posting_group_id" IS NULL AND "held_qty" IS NULL AND "ba_number" IS NULL)
);

-- I3 (BR7): a count owns BA files too.
ALTER TABLE "qc_attachments" DROP CONSTRAINT "qc_attachments_owner_check";
ALTER TABLE "qc_attachments" ADD CONSTRAINT "qc_attachments_owner_check" CHECK (
  ("owner_type" = 'INCOMING') = ("incoming_id" IS NOT NULL)
  AND ("owner_type" = 'ISSUE') = ("issue_id" IS NOT NULL)
  AND ("owner_type" = 'HANDOVER') = ("handover_id" IS NOT NULL)
  AND ("owner_type" = 'DECISION') = ("decision_id" IS NOT NULL)
  AND ("owner_type" = 'COUNT') = ("count_id" IS NOT NULL)
);
ALTER TABLE "qc_attachments" DROP CONSTRAINT "qc_attachments_document_type_owner_check";
ALTER TABLE "qc_attachments" ADD CONSTRAINT "qc_attachments_document_type_owner_check" CHECK (
  ("owner_type" IN ('DECISION', 'COUNT')) = ("document_type" = 'BERITA_ACARA')
  AND ("document_type" IN ('OTHER', 'BERITA_ACARA') OR "owner_type" = 'INCOMING')
);
