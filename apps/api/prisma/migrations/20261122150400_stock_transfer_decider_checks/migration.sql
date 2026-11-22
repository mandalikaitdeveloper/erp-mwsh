-- Whole-branch CODE review r1, CA-F1 and CA-F5 (D13): the decider and status invariants that the service already keeps.
-- A receipt without an approval is ACCEPTED at once; an approved or rejected receipt names its decider.
ALTER TABLE "stock_transfer_receipts" ADD CONSTRAINT "stock_transfer_receipts_approval_status_check"
    CHECK ("approval_required" OR "status" = 'ACCEPTED');
ALTER TABLE "stock_transfer_receipts" ADD CONSTRAINT "stock_transfer_receipts_decided_check"
    CHECK (NOT (("approval_required" AND "status" = 'ACCEPTED') OR "status" = 'REJECTED') OR "decided_by_id" IS NOT NULL);
ALTER TABLE "stock_transfer_receipts" ADD CONSTRAINT "stock_transfer_receipts_sequence_positive_check"
    CHECK ("sequence" > 0);
-- Only a LOSS can be rejected, and a rejected LOSS names its decider.
ALTER TABLE "stock_transfer_resolutions" ADD CONSTRAINT "stock_transfer_resolutions_rejected_decider_check"
    CHECK ("status" <> 'REJECTED' OR ("kind" = 'LOSS' AND "decided_by_id" IS NOT NULL));
-- A cancel reason is not blank, like every other reason CHECK of this module.
ALTER TABLE "stock_transfers" DROP CONSTRAINT "stock_transfers_cancel_check";
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_cancel_check"
    CHECK ("status" <> 'CANCELLED' OR ("cancel_reason" IS NOT NULL AND length(btrim("cancel_reason")) > 0 AND "cancelled_by_id" IS NOT NULL AND "cancelled_at" IS NOT NULL));
