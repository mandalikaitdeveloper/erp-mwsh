-- receive-quantity-difference BR1: the reference that the receive checked, per Incoming item. Null before the receive and
-- on rows from before this change.
ALTER TABLE "qc_incoming_items" ADD COLUMN "receive_reference_qty" DECIMAL(18,2);
ALTER TABLE "qc_incoming_items" ADD CONSTRAINT "qc_incoming_items_receive_reference_qty_check" CHECK (
  "receive_reference_qty" IS NULL OR "receive_reference_qty" >= 0
);

-- receive-quantity-difference BR4: the QC receipt of a QC_RECEIVE_DIFFERENCE notification.
ALTER TABLE "notifications" ADD COLUMN "receipt_id" TEXT;

-- CreateIndex
CREATE INDEX "notifications_receipt_id_po_id_idx" ON "notifications"("receipt_id", "po_id");

-- BR6: one notification per recipient and receipt.
CREATE UNIQUE INDEX "notifications_account_id_receipt_id_key" ON "notifications"("account_id", "receipt_id");

-- D13, AB5: the receipt belongs to the PO of the notification.
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_receipt_po_id_fkey" FOREIGN KEY ("receipt_id", "po_id") REFERENCES "purchase_receipts"("id", "po_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- I11 (lot-inspection BR34, receive-quantity-difference BR4): a notification has exactly the source of its type.
-- Same name, so the earlier tests that list it keep passing.
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_source_check";
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_source_check" CHECK (
  ("type" = 'PO_PAYMENT_RECORDED' AND "payment_id" IS NOT NULL AND "count_id" IS NULL AND "receipt_id" IS NULL)
  OR ("type" = 'QC_COUNT_DIFFERENCE' AND "count_id" IS NOT NULL AND "payment_id" IS NULL AND "receipt_id" IS NULL)
  OR ("type" = 'QC_RECEIVE_DIFFERENCE' AND "receipt_id" IS NOT NULL AND "payment_id" IS NULL AND "count_id" IS NULL)
);
