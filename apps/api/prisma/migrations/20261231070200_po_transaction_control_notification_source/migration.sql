-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "unit_event_id" TEXT,
ALTER COLUMN "po_id" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "notifications_unit_event_id_idx" ON "notifications"("unit_event_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_account_id_unit_event_id_key" ON "notifications"("account_id", "unit_event_id");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_unit_event_id_fkey" FOREIGN KEY ("unit_event_id") REFERENCES "recommendation_unit_events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- notifications_source_check widened (hand-written): the two new types need unit_event_id and no po_id; every old type keeps
-- po_id NOT NULL and its own source. Same name as in 20261231050100_purchase_payment_reminder.
-- Every stored row has an old type and a non-null po_id, so it passes (transaction-control data.md:223, :261).
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_source_check";
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_source_check" CHECK (
  ("type" = 'PO_PAYMENT_RECORDED' AND "payment_id" IS NOT NULL AND "count_id" IS NULL AND "receipt_id" IS NULL AND "reminder_id" IS NULL AND "po_id" IS NOT NULL AND "unit_event_id" IS NULL)
  OR ("type" = 'QC_COUNT_DIFFERENCE' AND "count_id" IS NOT NULL AND "payment_id" IS NULL AND "receipt_id" IS NULL AND "reminder_id" IS NULL AND "po_id" IS NOT NULL AND "unit_event_id" IS NULL)
  OR ("type" = 'QC_RECEIVE_DIFFERENCE' AND "receipt_id" IS NOT NULL AND "payment_id" IS NULL AND "count_id" IS NULL AND "reminder_id" IS NULL AND "po_id" IS NOT NULL AND "unit_event_id" IS NULL)
  OR ("type" = 'PO_PAYMENT_TERM_REMINDER' AND "reminder_id" IS NOT NULL AND "payment_id" IS NULL AND "count_id" IS NULL AND "receipt_id" IS NULL AND "po_id" IS NOT NULL AND "unit_event_id" IS NULL)
  OR ("type" IN ('RECOMMENDATION_WO_RETURNED', 'DRAFT_PO_ADJUSTED') AND "unit_event_id" IS NOT NULL AND "po_id" IS NULL AND "payment_id" IS NULL AND "count_id" IS NULL AND "receipt_id" IS NULL AND "reminder_id" IS NULL)
);
