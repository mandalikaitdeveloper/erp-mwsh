-- PO list default sorts use DESC primary + ASC id tiebreak. ASC requests accept
-- a sort cost instead of redundant reverse-direction indexes.
CREATE INDEX "purchase_orders_total_amount_id_idx" ON "purchase_orders"("total_amount" DESC, "id" ASC);

-- PO list default sort is created_at with an id tiebreak; the single-column
-- index cannot cover it, so replace it with the composite.
DROP INDEX "purchase_orders_created_at_idx";
CREATE INDEX "purchase_orders_created_at_id_idx" ON "purchase_orders"("created_at" DESC, "id" ASC);

-- Free-sample PO lines are valid at unit_price = 0; keep the persisted rule
-- aligned with the request and response contracts.
ALTER TABLE "purchase_order_items"
  DROP CONSTRAINT "purchase_order_items_quantity_check",
  ADD CONSTRAINT "purchase_order_items_quantity_check" CHECK (
    "ordered_qty" > 0 AND "cancelled_qty" >= 0 AND "cancelled_qty" <= "ordered_qty"
    AND "manual_qty" >= 0 AND "manual_qty" <= "ordered_qty" AND "unit_price" >= 0
  );

-- PO list search: items.some.rm_*_snapshot contains/insensitive (pg_trgm already enabled)
CREATE INDEX "purchase_order_items_rm_code_snapshot_trgm_idx" ON "purchase_order_items" USING GIN ("rm_code_snapshot" gin_trgm_ops);
CREATE INDEX "purchase_order_items_rm_name_snapshot_trgm_idx" ON "purchase_order_items" USING GIN ("rm_name_snapshot" gin_trgm_ops);
