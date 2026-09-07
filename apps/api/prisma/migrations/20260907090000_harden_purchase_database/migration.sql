-- Purchase database hardening. This migration intentionally fails on invalid
-- existing data instead of silently rewriting financial or receipt history.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE "purchase_orders"
  ADD CONSTRAINT "purchase_orders_exchange_rate_check"
    CHECK ("exchange_rate" > 0 AND "exchange_rate" <= 1000000),
  ADD CONSTRAINT "purchase_orders_amounts_check"
    CHECK (
      "subtotal_amount" >= 0 AND "subtotal_amount" <> 'NaN'::numeric
      AND "subtotal_amount_idr" >= 0 AND "subtotal_amount_idr" <> 'NaN'::numeric
      AND "total_amount" >= 0 AND "total_amount" <> 'NaN'::numeric
      AND "total_amount_idr" >= 0 AND "total_amount_idr" <> 'NaN'::numeric
    );

ALTER TABLE "purchase_order_charges"
  ADD CONSTRAINT "purchase_order_charges_contract_check"
    CHECK (
      "sort_order" >= 0
      AND "amount" >= 0 AND "amount" <> 'NaN'::numeric
      AND "amount_idr" >= 0 AND "amount_idr" <> 'NaN'::numeric
      AND (
        ("charge_type" = 'PERCENT' AND "percent_value" IS NOT NULL AND "percent_value" > 0 AND "percent_value" <= 100)
        OR
        ("charge_type" = 'FIXED' AND "percent_value" IS NULL AND "amount" > 0)
      )
    );

ALTER TABLE "purchase_order_payment_terms"
  ADD CONSTRAINT "purchase_order_payment_terms_contract_check"
    CHECK (
      "sort_order" >= 0
      AND "percent_of_total" > 0
      AND "percent_of_total" <= 100
      AND "amount" >= 0 AND "amount" <> 'NaN'::numeric
      AND "amount_idr" >= 0 AND "amount_idr" <> 'NaN'::numeric
      AND (("status" = 'UNPAID' AND "paid_at" IS NULL AND "paid_by" IS NULL) OR ("status" = 'PAID' AND "paid_at" IS NOT NULL AND "paid_by" IS NOT NULL))
    );

ALTER TABLE "purchase_receipt_items" ADD COLUMN "po_id" TEXT;

UPDATE "purchase_receipt_items" AS receipt_item
SET "po_id" = receipt."po_id"
FROM "purchase_receipts" AS receipt
WHERE receipt."id" = receipt_item."receipt_id";

ALTER TABLE "purchase_receipt_items"
  ALTER COLUMN "po_id" SET NOT NULL;

CREATE UNIQUE INDEX "purchase_receipts_id_po_id_key" ON "purchase_receipts" ("id", "po_id");
CREATE UNIQUE INDEX "purchase_order_items_id_po_id_key" ON "purchase_order_items" ("id", "po_id");

ALTER TABLE "purchase_receipt_items"
  DROP CONSTRAINT "purchase_receipt_items_receipt_id_fkey",
  DROP CONSTRAINT "purchase_receipt_items_po_item_id_fkey",
  ADD CONSTRAINT "purchase_receipt_items_receipt_po_id_fkey"
    FOREIGN KEY ("receipt_id", "po_id") REFERENCES "purchase_receipts" ("id", "po_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "purchase_receipt_items_po_item_po_id_fkey"
    FOREIGN KEY ("po_item_id", "po_id") REFERENCES "purchase_order_items" ("id", "po_id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "purchase_receipt_items_po_id_idx" ON "purchase_receipt_items" ("po_id");

CREATE INDEX IF NOT EXISTS "purchase_orders_po_number_trgm_idx"
  ON "purchase_orders" USING GIN ("po_number" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "purchase_orders_slug_trgm_idx"
  ON "purchase_orders" USING GIN ("slug" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "raw_materials_name_trgm_idx"
  ON "raw_materials" USING GIN ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "raw_materials_barcode_trgm_idx"
  ON "raw_materials" USING GIN ("barcode" gin_trgm_ops);

DROP INDEX IF EXISTS "purchase_order_items_rm_id_idx";
DROP INDEX IF EXISTS "purchase_order_items_po_id_idx";
DROP INDEX IF EXISTS "purchase_order_charges_po_id_idx";
DROP INDEX IF EXISTS "purchase_order_payment_terms_po_id_idx";
DROP INDEX IF EXISTS "po_work_order_allocations_work_order_id_idx";

COMMIT;
