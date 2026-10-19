-- SEC-QC-08: the Goods Issue and handover lists filter and sort by occurred_on and sort by created_at.

-- CreateIndex
CREATE INDEX "qc_issues_occurred_on_idx" ON "qc_issues"("occurred_on");

-- CreateIndex
CREATE INDEX "qc_issues_created_at_idx" ON "qc_issues"("created_at");

-- CreateIndex
CREATE INDEX "qc_handovers_occurred_on_idx" ON "qc_handovers"("occurred_on");

-- CreateIndex
CREATE INDEX "qc_handovers_created_at_idx" ON "qc_handovers"("created_at");
