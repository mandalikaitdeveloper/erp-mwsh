ALTER TABLE "qc_counts" DROP CONSTRAINT "qc_counts_reason_check";
ALTER TABLE "qc_counts" ADD CONSTRAINT "qc_counts_reason_check"
    CHECK (("matches_sj" AND "actual_qty" = "expected_qty") OR (NOT "matches_sj" AND ("reason" IS NOT NULL OR "actual_qty" = "expected_qty")));
