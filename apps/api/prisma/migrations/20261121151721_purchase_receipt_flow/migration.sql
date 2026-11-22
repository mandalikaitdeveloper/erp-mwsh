-- CreateEnum
CREATE TYPE "QCIncomingCoverageRule" AS ENUM ('LEGACY', 'COUNT');

-- CreateEnum
CREATE TYPE "PurchaseRejectFollowupStatus" AS ENUM ('PENDING', 'DONE', 'VOIDED');

-- CreateEnum
CREATE TYPE "PurchaseRejectFollowupOutcome" AS ENUM ('REPLACE', 'CLOSE_SHORT');

-- CreateEnum
CREATE TYPE "PurchaseReceiptQuantityCorrectionSourceKind" AS ENUM ('COUNT', 'REJECT_REPLACE', 'REJECT_REPLACE_REVERSAL');

-- AlterTable
ALTER TABLE "purchase_receipt_quantity_corrections" ADD COLUMN     "reject_followup_id" UUID,
ADD COLUMN     "source_kind" "PurchaseReceiptQuantityCorrectionSourceKind" NOT NULL DEFAULT 'COUNT';

-- AlterTable
-- Existing incomings keep today's posting at physical receipt: the column is added with DEFAULT 'LEGACY'
-- so every existing row becomes LEGACY (BR12); only then does the default switch to COUNT for new rows.
ALTER TABLE "qc_incomings" ADD COLUMN     "coverage_rule" "QCIncomingCoverageRule" NOT NULL DEFAULT 'LEGACY',
ADD COLUMN     "tracking_shipment_id" TEXT;

ALTER TABLE "qc_incomings" ALTER COLUMN "coverage_rule" SET DEFAULT 'COUNT';

-- CreateTable
CREATE TABLE "purchase_reject_followups" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "po_id" TEXT NOT NULL,
    "po_item_id" TEXT NOT NULL,
    "qc_lot_id" UUID NOT NULL,
    "qc_decision_id" UUID NOT NULL,
    "reject_qty" DECIMAL(18,2) NOT NULL,
    "status" "PurchaseRejectFollowupStatus" NOT NULL DEFAULT 'PENDING',
    "outcome" "PurchaseRejectFollowupOutcome",
    "reason" VARCHAR(500),
    "decided_by" VARCHAR(100),
    "decided_at" TIMESTAMP(3),
    "voided_by" VARCHAR(100),
    "voided_at" TIMESTAMP(3),
    "voided_by_correction_id" UUID,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_reject_followups_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_reject_followups_slug_key" ON "purchase_reject_followups"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_reject_followups_qc_decision_id_key" ON "purchase_reject_followups"("qc_decision_id");

-- CreateIndex
CREATE INDEX "purchase_reject_followups_po_id_status_idx" ON "purchase_reject_followups"("po_id", "status");

-- CreateIndex
CREATE INDEX "purchase_reject_followups_po_item_id_idx" ON "purchase_reject_followups"("po_item_id");

-- CreateIndex
CREATE INDEX "purchase_reject_followups_qc_lot_id_idx" ON "purchase_reject_followups"("qc_lot_id");

-- CreateIndex
CREATE INDEX "purchase_reject_followups_voided_by_correction_id_idx" ON "purchase_reject_followups"("voided_by_correction_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_reject_followups_qc_decision_id_qc_lot_id_key" ON "purchase_reject_followups"("qc_decision_id", "qc_lot_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_reject_followups_po_idempotency_unique" ON "purchase_reject_followups"("po_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "purchase_receipt_quantity_corrections_reject_followup_id_idx" ON "purchase_receipt_quantity_corrections"("reject_followup_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_decisions_id_lot_id_key" ON "qc_decisions"("id", "lot_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_incomings_tracking_shipment_id_key" ON "qc_incomings"("tracking_shipment_id");

-- CreateIndex
CREATE UNIQUE INDEX "qc_incomings_tracking_shipment_id_po_id_key" ON "qc_incomings"("tracking_shipment_id", "po_id");

-- AddForeignKey
ALTER TABLE "qc_incomings" ADD CONSTRAINT "qc_incomings_tracking_shipment_po_fkey" FOREIGN KEY ("tracking_shipment_id", "po_id") REFERENCES "purchase_tracking_shipments"("id", "po_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_quantity_corrections" ADD CONSTRAINT "prqc_reject_followup_id_fkey" FOREIGN KEY ("reject_followup_id") REFERENCES "purchase_reject_followups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_reject_followups" ADD CONSTRAINT "purchase_reject_followups_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_reject_followups" ADD CONSTRAINT "prf_po_item_po_id_fkey" FOREIGN KEY ("po_item_id", "po_id") REFERENCES "purchase_order_items"("id", "po_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_reject_followups" ADD CONSTRAINT "prf_qc_lot_id_fkey" FOREIGN KEY ("qc_lot_id") REFERENCES "qc_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_reject_followups" ADD CONSTRAINT "prf_qc_decision_lot_fkey" FOREIGN KEY ("qc_decision_id", "qc_lot_id") REFERENCES "qc_decisions"("id", "lot_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_reject_followups" ADD CONSTRAINT "prf_voided_by_correction_id_fkey" FOREIGN KEY ("voided_by_correction_id") REFERENCES "qc_incoming_corrections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECK constraints (data.md -> Invariants and constraints)
ALTER TABLE "purchase_reject_followups" ADD CONSTRAINT "purchase_reject_followups_reject_qty_check" CHECK ("reject_qty" > 0);

ALTER TABLE "purchase_reject_followups" ADD CONSTRAINT "purchase_reject_followups_status_shape_check" CHECK (
    ("status" = 'PENDING'
        AND "outcome" IS NULL AND "reason" IS NULL AND "decided_by" IS NULL AND "decided_at" IS NULL
        AND "voided_by" IS NULL AND "voided_at" IS NULL AND "voided_by_correction_id" IS NULL)
    OR ("status" = 'DONE'
        AND "outcome" IS NOT NULL AND "reason" IS NOT NULL AND "decided_by" IS NOT NULL AND "decided_at" IS NOT NULL
        AND "voided_by" IS NULL AND "voided_at" IS NULL AND "voided_by_correction_id" IS NULL)
    OR ("status" = 'VOIDED'
        AND "voided_by" IS NOT NULL AND "voided_at" IS NOT NULL AND "voided_by_correction_id" IS NOT NULL)
);

ALTER TABLE "purchase_receipt_quantity_corrections" ADD CONSTRAINT "prqc_reject_followup_kind_check" CHECK (
    ("source_kind" IN ('REJECT_REPLACE', 'REJECT_REPLACE_REVERSAL')) = ("reject_followup_id" IS NOT NULL)
);

-- Partial unique indexes: one REJECT_REPLACE and one REJECT_REPLACE_REVERSAL row per follow-up
CREATE UNIQUE INDEX "prqc_reject_replace_one_per_followup" ON "purchase_receipt_quantity_corrections"("reject_followup_id") WHERE "source_kind" = 'REJECT_REPLACE';

CREATE UNIQUE INDEX "prqc_reject_replace_reversal_one_per_followup" ON "purchase_receipt_quantity_corrections"("reject_followup_id") WHERE "source_kind" = 'REJECT_REPLACE_REVERSAL';
