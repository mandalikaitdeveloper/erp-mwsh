-- PU1 draft PO core (docs/modules/purchase/draft-po-management/data.md → Migrations). Data-preserving: no row changes.
-- The enum values of PurchaseOrderChangeType commit in 20261230000200_po_change_draft_types before this file names them.

-- AlterTable
ALTER TABLE "purchase_order_items" ADD COLUMN     "manual_priority" "RMWorkOrderPriority";

-- CreateTable
CREATE TABLE "purchase_order_bulk_requests" (
    "id" TEXT NOT NULL,
    "idempotency_scope" VARCHAR(100) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "response" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_order_bulk_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_bulk_requests_idempotency_scope_idempotency__key" ON "purchase_order_bulk_requests"("idempotency_scope", "idempotency_key");

-- AddCheck (hand-written, D13): a draft line may hold ordered_qty = 0 (data.md → Data rules). Only the first clause
-- changes (> 0 becomes >= 0); every other clause is the one of 20260825090000_add_purchase_order_list_indexes. Every
-- stored line has ordered_qty > 0, so every old row passes.
ALTER TABLE "purchase_order_items"
  DROP CONSTRAINT "purchase_order_items_quantity_check",
  ADD CONSTRAINT "purchase_order_items_quantity_check" CHECK (
    "ordered_qty" >= 0 AND "cancelled_qty" >= 0 AND "cancelled_qty" <= "ordered_qty"
    AND "manual_qty" >= 0 AND "manual_qty" <= "ordered_qty" AND "unit_price" >= 0
  );

-- AddCheck (hand-written, D13): a DRAFT_* history row belongs to the PO, never to a line, so the replace (which deletes
-- and recreates lines) never meets the Restrict FK from a draft history row. Every stored row has an old type, so it passes.
ALTER TABLE "purchase_order_changes" ADD CONSTRAINT "purchase_order_changes_draft_row_check" CHECK (
  "type" NOT IN ('DRAFT_CREATED', 'DRAFT_GENERATED', 'DRAFT_UPDATED') OR "po_item_id" IS NULL
);

-- AddCheck (hand-written, D13): request_hash is a SHA-256 hex digest. The table is new, so it holds no row.
ALTER TABLE "purchase_order_bulk_requests" ADD CONSTRAINT "purchase_order_bulk_requests_hash_check" CHECK (char_length("request_hash") = 64);
