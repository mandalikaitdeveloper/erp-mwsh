-- The receipt of a Penyerahan by its warehouse (docs/modules/qc/final-decision/README.md, BR37 to BR40).

-- AlterTable
ALTER TABLE "qc_handover_items" ADD COLUMN "received_qty" DECIMAL(18,2);
ALTER TABLE "qc_handovers" ADD COLUMN "difference_reason" VARCHAR(500);

-- Each document before this release posted its whole quantity.
UPDATE "qc_handover_items" AS item SET "received_qty" = item."qty"
FROM "qc_handovers" AS document
WHERE document."id" = item."handover_id" AND document."status" IN ('RECEIVED', 'REVERSED');

-- The warehouse never receives more than QC sent.
ALTER TABLE "qc_handover_items" ADD CONSTRAINT "qc_handover_items_received_qty_check"
  CHECK ("received_qty" IS NULL OR ("received_qty" >= 0 AND "received_qty" <= "qty"));
-- A sent document names who sent it, and it has no receipt yet.
ALTER TABLE "qc_handovers" ADD CONSTRAINT "qc_handovers_sent_check"
  CHECK ("status" <> 'SENT' OR ("surrendered_by_id" IS NOT NULL AND "received_at" IS NULL AND "receive_posting_group_id" IS NULL));
-- The person who sent the goods does not receive them.
ALTER TABLE "qc_handovers" ADD CONSTRAINT "qc_handovers_receiver_check"
  CHECK ("received_by_id" IS NULL OR "surrendered_by_id" IS NULL OR "received_by_id" <> "surrendered_by_id");
