-- A REJECT_REPLACE quantity correction comes from a follow-up outcome, not from a count or a QC correction.
-- Data-preserving: every existing row is COUNT and already meets the second branch.
ALTER TABLE "purchase_receipt_quantity_corrections" DROP CONSTRAINT "prqc_source_check";
ALTER TABLE "purchase_receipt_quantity_corrections" ADD CONSTRAINT "prqc_source_check" CHECK (
  ("source_kind" = 'REJECT_REPLACE' AND "count_id" IS NULL AND "incoming_correction_id" IS NULL)
  OR ("source_kind" <> 'REJECT_REPLACE' AND num_nonnulls("count_id", "incoming_correction_id") = 1)
);
