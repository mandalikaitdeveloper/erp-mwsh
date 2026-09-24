-- Approval inbox query paths: additive indexes only.
CREATE INDEX "purchase_approvals_purchase_order_id_decision_submitted_by_idx"
  ON "purchase_approvals"("purchase_order_id", "decision", "submitted_by");

CREATE INDEX "purchase_orders_status_updated_at_id_idx"
  ON "purchase_orders"("status", "updated_at", "id");

CREATE INDEX "purchase_orders_created_by_idx"
  ON "purchase_orders"("created_by");
