-- AlterTable
ALTER TABLE "item_stock_sales_imports" ADD COLUMN     "cancel_request_hash" VARCHAR(64);

-- BR93: the cancel fields (now seven, with the request hash) are all null when POSTED and all set when CANCELLED.
ALTER TABLE "item_stock_sales_imports" DROP CONSTRAINT "item_stock_sales_imports_status_check";

ALTER TABLE "item_stock_sales_imports" ADD CONSTRAINT "item_stock_sales_imports_status_check" CHECK (
  ("status" = 'POSTED' AND num_nulls("cancelled_at", "cancelled_by", "cancel_reason", "cancel_posting_group_id", "cancel_idempotency_scope", "cancel_idempotency_key", "cancel_request_hash") = 7)
  OR ("status" = 'CANCELLED' AND num_nonnulls("cancelled_at", "cancelled_by", "cancel_reason", "cancel_posting_group_id", "cancel_idempotency_scope", "cancel_idempotency_key", "cancel_request_hash") = 7)
);
