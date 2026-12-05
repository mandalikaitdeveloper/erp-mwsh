-- S7e migration 2 (ADR 0027; item-stock data.md → S7e): tables, columns, and CHECKs.
-- Data-preserving: no backfill, no row change. RETURN is usable here because migration 1 committed it.

-- CreateEnum
CREATE TYPE "ItemStockOutletReturnStatus" AS ENUM ('POSTED', 'REVERSED');

-- CreateEnum
CREATE TYPE "ItemStockDisposalStatus" AS ENUM ('WAITING_APPROVAL', 'APPROVED', 'CANCELLED');

-- AlterTable
ALTER TABLE "item_stock_document_attachments" ADD COLUMN     "disposal_id" UUID,
ADD COLUMN     "outlet_return_id" UUID,
ALTER COLUMN "document_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "item_stock_movements" ADD COLUMN     "disposal_id" UUID,
ADD COLUMN     "outlet_return_id" UUID;

-- CreateTable
CREATE TABLE "item_stock_outlet_returns" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "document_number" VARCHAR(30) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "ItemStockOutletReturnStatus" NOT NULL DEFAULT 'POSTED',
    "warehouse_id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "occurred_on" DATE NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "notes" VARCHAR(2000),
    "posting_group_id" UUID NOT NULL,
    "reversal_posting_group_id" UUID,
    "reversed_by" VARCHAR(100),
    "reversed_at" TIMESTAMP(3),
    "reversal_reason" VARCHAR(500),
    "reversal_idempotency_key" UUID,
    "reversal_request_hash" VARCHAR(64),
    "idempotency_scope" VARCHAR(64) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_stock_outlet_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_stock_outlet_return_lines" (
    "id" UUID NOT NULL,
    "outlet_return_id" UUID NOT NULL,
    "item_id" TEXT NOT NULL,
    "item_type" "ItemType" NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_stock_outlet_return_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_stock_disposals" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "document_number" VARCHAR(30) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "ItemStockDisposalStatus" NOT NULL DEFAULT 'WAITING_APPROVAL',
    "warehouse_id" TEXT NOT NULL,
    "occurred_on" DATE NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "notes" VARCHAR(2000),
    "approved_by" VARCHAR(100),
    "approved_at" TIMESTAMP(3),
    "approval_posting_group_id" UUID,
    "cancelled_by" VARCHAR(100),
    "cancelled_at" TIMESTAMP(3),
    "cancel_reason" VARCHAR(500),
    "idempotency_scope" VARCHAR(64) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_stock_disposals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_stock_disposal_lines" (
    "id" UUID NOT NULL,
    "disposal_id" UUID NOT NULL,
    "item_id" TEXT NOT NULL,
    "item_type" "ItemType" NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL,
    "reserved_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_stock_disposal_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_outlet_returns_slug_key" ON "item_stock_outlet_returns"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_outlet_returns_document_number_key" ON "item_stock_outlet_returns"("document_number");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_outlet_returns_posting_group_id_key" ON "item_stock_outlet_returns"("posting_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_outlet_returns_reversal_posting_group_id_key" ON "item_stock_outlet_returns"("reversal_posting_group_id");

-- CreateIndex
CREATE INDEX "item_stock_outlet_returns_warehouse_id_created_at_idx" ON "item_stock_outlet_returns"("warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "item_stock_outlet_returns_outlet_id_created_at_idx" ON "item_stock_outlet_returns"("outlet_id", "created_at");

-- CreateIndex
CREATE INDEX "item_stock_outlet_returns_status_created_at_idx" ON "item_stock_outlet_returns"("status", "created_at");

-- CreateIndex
CREATE INDEX "item_stock_outlet_returns_created_at_idx" ON "item_stock_outlet_returns"("created_at");

-- CreateIndex
CREATE INDEX "item_stock_outlet_returns_occurred_on_idx" ON "item_stock_outlet_returns"("occurred_on");

-- CreateIndex
CREATE INDEX "item_stock_or_number_trgm_idx" ON "item_stock_outlet_returns" USING GIN ("document_number" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_outlet_returns_idempotency_key" ON "item_stock_outlet_returns"("idempotency_scope", "idempotency_key");

-- CreateIndex
CREATE INDEX "item_stock_outlet_return_lines_item_id_idx" ON "item_stock_outlet_return_lines"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_outlet_return_lines_outlet_return_id_item_id_key" ON "item_stock_outlet_return_lines"("outlet_return_id", "item_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_disposals_slug_key" ON "item_stock_disposals"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_disposals_document_number_key" ON "item_stock_disposals"("document_number");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_disposals_approval_posting_group_id_key" ON "item_stock_disposals"("approval_posting_group_id");

-- CreateIndex
CREATE INDEX "item_stock_disposals_warehouse_id_created_at_idx" ON "item_stock_disposals"("warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "item_stock_disposals_status_created_at_idx" ON "item_stock_disposals"("status", "created_at");

-- CreateIndex
CREATE INDEX "item_stock_disposals_created_at_idx" ON "item_stock_disposals"("created_at");

-- CreateIndex
CREATE INDEX "item_stock_disposals_occurred_on_idx" ON "item_stock_disposals"("occurred_on");

-- CreateIndex
CREATE INDEX "item_stock_dp_number_trgm_idx" ON "item_stock_disposals" USING GIN ("document_number" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_disposals_idempotency_key" ON "item_stock_disposals"("idempotency_scope", "idempotency_key");

-- CreateIndex
CREATE INDEX "item_stock_disposal_lines_item_id_idx" ON "item_stock_disposal_lines"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_disposal_lines_disposal_id_item_id_key" ON "item_stock_disposal_lines"("disposal_id", "item_id");

-- CreateIndex
CREATE INDEX "item_stock_document_attachments_outlet_return_id_created_at_idx" ON "item_stock_document_attachments"("outlet_return_id", "created_at");

-- CreateIndex
CREATE INDEX "item_stock_document_attachments_disposal_id_created_at_idx" ON "item_stock_document_attachments"("disposal_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_document_attachments_outlet_return_id_idempotenc_key" ON "item_stock_document_attachments"("outlet_return_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_document_attachments_disposal_id_idempotency_key_key" ON "item_stock_document_attachments"("disposal_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "item_stock_movements_outlet_return_id_idx" ON "item_stock_movements"("outlet_return_id");

-- CreateIndex
CREATE INDEX "item_stock_movements_disposal_id_idx" ON "item_stock_movements"("disposal_id");

-- AddForeignKey
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_outlet_return_id_fkey" FOREIGN KEY ("outlet_return_id") REFERENCES "item_stock_outlet_returns"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_disposal_id_fkey" FOREIGN KEY ("disposal_id") REFERENCES "item_stock_disposals"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_stock_document_attachments" ADD CONSTRAINT "item_stock_document_attachments_outlet_return_id_fkey" FOREIGN KEY ("outlet_return_id") REFERENCES "item_stock_outlet_returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_stock_document_attachments" ADD CONSTRAINT "item_stock_document_attachments_disposal_id_fkey" FOREIGN KEY ("disposal_id") REFERENCES "item_stock_disposals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_stock_outlet_returns" ADD CONSTRAINT "item_stock_outlet_returns_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_stock_outlet_returns" ADD CONSTRAINT "item_stock_outlet_returns_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_stock_outlet_return_lines" ADD CONSTRAINT "item_stock_outlet_return_lines_outlet_return_id_fkey" FOREIGN KEY ("outlet_return_id") REFERENCES "item_stock_outlet_returns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_stock_outlet_return_lines" ADD CONSTRAINT "item_stock_outlet_return_lines_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_stock_disposals" ADD CONSTRAINT "item_stock_disposals_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_stock_disposal_lines" ADD CONSTRAINT "item_stock_disposal_lines_disposal_id_fkey" FOREIGN KEY ("disposal_id") REFERENCES "item_stock_disposals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_stock_disposal_lines" ADD CONSTRAINT "item_stock_disposal_lines_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Keep RETURN off the old FG and RM tables (ADR 0027 D1).
ALTER TABLE "fg_stocks" ADD CONSTRAINT "fg_stocks_no_return_check" CHECK ("stock_condition" <> 'RETURN');
ALTER TABLE "rm_stocks" ADD CONSTRAINT "rm_stocks_no_return_check" CHECK ("stock_condition" <> 'RETURN');
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_no_return_check" CHECK ("stock_condition" <> 'RETURN');
ALTER TABLE "stock_condition_documents" ADD CONSTRAINT "stock_condition_documents_no_return_check" CHECK ("from_condition" <> 'RETURN' AND "to_condition" <> 'RETURN');
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_legacy_no_return_check" CHECK ("stock_domain" <> 'LEGACY' OR "stock_condition" <> 'RETURN');
ALTER TABLE "qc_issue_items" ADD CONSTRAINT "qc_issue_items_no_return_check" CHECK ("source_condition" <> 'RETURN');

-- Condition document moves (README BR67, BR68).
ALTER TABLE "item_stock_condition_documents" DROP CONSTRAINT "item_stock_cd_direction_check";
ALTER TABLE "item_stock_condition_documents" ADD CONSTRAINT "item_stock_cd_direction_check" CHECK (
  ("operation" = 'RECLASSIFY' AND (("from_condition" = 'GOOD' AND "to_condition" = 'REJECT') OR ("from_condition" = 'GOOD' AND "to_condition" = 'RETURN') OR ("from_condition" = 'RETURN' AND "to_condition" = 'REJECT')))
  OR ("operation" = 'REVERSAL' AND (("from_condition" = 'REJECT' AND "to_condition" = 'GOOD') OR ("from_condition" = 'RETURN' AND "to_condition" = 'GOOD') OR ("from_condition" = 'REJECT' AND "to_condition" = 'RETURN')))
);

-- Reservations on GOOD, REJECT, and RETURN; never HOLD (ADR 0027 D5, ADR 0025 D3 amended).
ALTER TABLE "item_stock_balances" DROP CONSTRAINT "item_stock_balances_reserved_good_check";
ALTER TABLE "item_stock_balances" ADD CONSTRAINT "item_stock_balances_reserved_condition_check" CHECK ("stock_condition" <> 'HOLD' OR "reserved_qty" = 0);

-- Item transfer lines: GOOD for any item type; REJECT and RETURN for FG items only (README BR71).
ALTER TABLE "stock_transfer_items" DROP CONSTRAINT "stock_transfer_items_item_good_check";
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_item_condition_check" CHECK ("stock_domain" <> 'ITEM' OR "stock_condition" = 'GOOD' OR ("item_type" = 'FG' AND "stock_condition" IN ('REJECT', 'RETURN')));

-- A movement names at most one document.
ALTER TABLE "item_stock_movements" DROP CONSTRAINT "item_stock_movements_one_document_check";
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_one_document_check" CHECK (num_nonnulls("condition_document_id", "stock_transfer_id", "stock_opname_id", "outlet_return_id", "disposal_id") <= 1);

-- An attachment belongs to exactly one document.
ALTER TABLE "item_stock_document_attachments" ADD CONSTRAINT "item_stock_da_one_parent_check" CHECK (num_nonnulls("document_id", "outlet_return_id", "disposal_id") = 1);

-- Outlet return receipts (README BR68, BR69).
ALTER TABLE "item_stock_outlet_returns" ADD CONSTRAINT "item_stock_or_version_check" CHECK ("version" >= 1);
ALTER TABLE "item_stock_outlet_returns" ADD CONSTRAINT "item_stock_or_reason_check" CHECK (length(btrim("reason")) > 0);
ALTER TABLE "item_stock_outlet_returns" ADD CONSTRAINT "item_stock_or_reversal_check" CHECK (
  ("status" = 'POSTED' AND "reversal_posting_group_id" IS NULL AND "reversed_by" IS NULL AND "reversed_at" IS NULL AND "reversal_reason" IS NULL)
  OR ("status" = 'REVERSED' AND "reversal_posting_group_id" IS NOT NULL AND "reversed_by" IS NOT NULL AND "reversed_at" IS NOT NULL AND "reversal_reason" IS NOT NULL AND length(btrim("reversal_reason")) > 0)
);
ALTER TABLE "item_stock_outlet_return_lines" ADD CONSTRAINT "item_stock_orl_item_type_check" CHECK ("item_type" = 'FG');
ALTER TABLE "item_stock_outlet_return_lines" ADD CONSTRAINT "item_stock_orl_qty_check" CHECK ("qty" > 0 AND "qty" = trunc("qty"));

-- Disposals (README BR70).
ALTER TABLE "item_stock_disposals" ADD CONSTRAINT "item_stock_dp_version_check" CHECK ("version" >= 1);
ALTER TABLE "item_stock_disposals" ADD CONSTRAINT "item_stock_dp_reason_check" CHECK (length(btrim("reason")) > 0);
ALTER TABLE "item_stock_disposals" ADD CONSTRAINT "item_stock_dp_approval_check" CHECK (
  ("status" = 'APPROVED' AND "approved_by" IS NOT NULL AND "approved_at" IS NOT NULL AND "approval_posting_group_id" IS NOT NULL)
  OR ("status" <> 'APPROVED' AND "approved_by" IS NULL AND "approved_at" IS NULL AND "approval_posting_group_id" IS NULL)
);
ALTER TABLE "item_stock_disposals" ADD CONSTRAINT "item_stock_dp_cancel_check" CHECK (
  ("status" = 'CANCELLED' AND "cancelled_by" IS NOT NULL AND "cancelled_at" IS NOT NULL AND "cancel_reason" IS NOT NULL AND length(btrim("cancel_reason")) > 0)
  OR ("status" <> 'CANCELLED' AND "cancelled_by" IS NULL AND "cancelled_at" IS NULL AND "cancel_reason" IS NULL)
);
ALTER TABLE "item_stock_disposal_lines" ADD CONSTRAINT "item_stock_dpl_item_type_check" CHECK ("item_type" = 'FG');
ALTER TABLE "item_stock_disposal_lines" ADD CONSTRAINT "item_stock_dpl_qty_check" CHECK ("qty" > 0 AND "qty" = trunc("qty"));
ALTER TABLE "item_stock_disposal_lines" ADD CONSTRAINT "item_stock_dpl_reserved_check" CHECK ("reserved_qty" >= 0 AND "reserved_qty" = trunc("reserved_qty") AND "reserved_qty" <= "qty");

