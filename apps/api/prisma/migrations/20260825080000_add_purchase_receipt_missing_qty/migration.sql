ALTER TABLE "purchase_receipt_items"
  ADD COLUMN "missing_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
  ALTER COLUMN "stock_movement_id" DROP NOT NULL;

ALTER TABLE "purchase_receipt_items"
  DROP CONSTRAINT "purchase_receipt_items_quantity_check";

ALTER TABLE "purchase_receipt_items"
  ADD CONSTRAINT "purchase_receipt_items_quantity_check"
    CHECK ("qty" >= 0 AND "missing_qty" >= 0 AND ("qty" + "missing_qty") > 0);
