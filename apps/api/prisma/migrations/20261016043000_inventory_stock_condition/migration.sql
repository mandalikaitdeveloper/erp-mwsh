-- Stock condition foundation (plan task S01).
-- ADD COLUMN ... DEFAULT 'GOOD' backfills every legacy rm_stocks, fg_stocks, and stock_movements row as GOOD.
-- qty, qty_before, ref_type/ref_id, and correction links stay unchanged.
-- Production deploy is blocked until the stock owner verifies the composition of old balances (spec section 8, cutover S10).
-- The CHECK constraints fail the migration when a legacy balance is negative; verify that before deploy.

-- CreateEnum
CREATE TYPE "WarehouseStockRole" AS ENUM ('STANDARD', 'QC_INCOMING');

-- CreateEnum
CREATE TYPE "MovementLocationType" AS ENUM ('WAREHOUSE', 'OUTLET');

-- CreateEnum
CREATE TYPE "StockCondition" AS ENUM ('GOOD', 'HOLD', 'REJECT');

-- CreateEnum
CREATE TYPE "ConditionDocumentStatus" AS ENUM ('POSTED', 'REVERSED');

-- CreateEnum
CREATE TYPE "ConditionDocumentOperation" AS ENUM ('RECLASSIFY', 'REVERSAL');

-- DropUniqueConstraint (created as a table constraint in 20260720000001)
ALTER TABLE "fg_stocks" DROP CONSTRAINT "fg_stocks_fg_id_location_id_period_month_key";

-- DropIndex
DROP INDEX "fg_stocks_period_month_location_id_fg_id_idx";

-- DropIndex
DROP INDEX "rm_stocks_period_month_location_id_rm_id_idx";

-- DropUniqueConstraint (created as a table constraint in 20260720000001)
ALTER TABLE "rm_stocks" DROP CONSTRAINT "rm_stocks_rm_id_location_id_period_month_key";

-- AlterTable
ALTER TABLE "fg_stocks" ADD COLUMN     "stock_condition" "StockCondition" NOT NULL DEFAULT 'GOOD';

-- AlterTable
ALTER TABLE "rm_stocks" ADD COLUMN     "stock_condition" "StockCondition" NOT NULL DEFAULT 'GOOD';

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "condition_document_id" UUID,
ADD COLUMN     "idempotency_key" UUID,
ADD COLUMN     "idempotency_scope" VARCHAR(64),
ADD COLUMN     "posting_group_id" UUID,
ADD COLUMN     "request_hash" VARCHAR(64),
ADD COLUMN     "stock_condition" "StockCondition" NOT NULL DEFAULT 'GOOD';

-- AlterTable
ALTER TABLE "warehouses" ADD COLUMN     "stock_role" "WarehouseStockRole" NOT NULL DEFAULT 'STANDARD';

-- CreateTable
CREATE TABLE "stock_condition_documents" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "document_number" VARCHAR(30) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "ConditionDocumentStatus" NOT NULL DEFAULT 'POSTED',
    "operation" "ConditionDocumentOperation" NOT NULL,
    "entity_type" "MovementEntityType" NOT NULL,
    "entity_id" VARCHAR(36) NOT NULL,
    "location_type" "MovementLocationType" NOT NULL,
    "location_id" VARCHAR(255) NOT NULL,
    "from_condition" "StockCondition" NOT NULL,
    "to_condition" "StockCondition" NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL,
    "occurred_on" DATE NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "notes" VARCHAR(2000),
    "posting_group_id" UUID NOT NULL,
    "source_type" VARCHAR(50),
    "source_id" UUID,
    "idempotency_scope" VARCHAR(64) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "reversal_of_id" UUID,
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_condition_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_document_attachments" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "document_id" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "file_key" VARCHAR(255) NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "uploaded_by" VARCHAR(100) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),
    "deleted_by" VARCHAR(100),
    "delete_reason" VARCHAR(500),
    "delete_idempotency_key" UUID,
    "delete_request_hash" VARCHAR(64),

    CONSTRAINT "stock_document_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stock_condition_documents_slug_key" ON "stock_condition_documents"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "stock_condition_documents_document_number_key" ON "stock_condition_documents"("document_number");

-- CreateIndex
CREATE UNIQUE INDEX "stock_condition_documents_posting_group_id_key" ON "stock_condition_documents"("posting_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_condition_documents_reversal_of_id_key" ON "stock_condition_documents"("reversal_of_id");

-- CreateIndex
CREATE INDEX "stock_condition_documents_entity_type_entity_id_idx" ON "stock_condition_documents"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "stock_condition_documents_location_id_created_at_idx" ON "stock_condition_documents"("location_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_condition_documents_status_created_at_idx" ON "stock_condition_documents"("status", "created_at");

-- CreateIndex
CREATE INDEX "stock_condition_documents_created_at_idx" ON "stock_condition_documents"("created_at");

-- CreateIndex
CREATE INDEX "stock_condition_documents_source_type_source_id_idx" ON "stock_condition_documents"("source_type", "source_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_condition_documents_idempotency_key" ON "stock_condition_documents"("idempotency_scope", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "stock_document_attachments_slug_key" ON "stock_document_attachments"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "stock_document_attachments_file_key_key" ON "stock_document_attachments"("file_key");

-- CreateIndex
CREATE INDEX "stock_document_attachments_document_id_deleted_at_idx" ON "stock_document_attachments"("document_id", "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "stock_document_attachments_document_id_idempotency_key_key" ON "stock_document_attachments"("document_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "stock_document_attachments_document_id_delete_idempotency_k_key" ON "stock_document_attachments"("document_id", "delete_idempotency_key");

-- CreateIndex
CREATE INDEX "fg_stocks_period_month_location_id_stock_condition_fg_id_idx" ON "fg_stocks"("period_month", "location_id", "stock_condition", "fg_id");

-- CreateIndex
CREATE UNIQUE INDEX "fg_stocks_fg_id_location_id_stock_condition_period_month_key" ON "fg_stocks"("fg_id", "location_id", "stock_condition", "period_month");

-- CreateIndex
CREATE INDEX "rm_stocks_period_month_location_id_stock_condition_rm_id_idx" ON "rm_stocks"("period_month", "location_id", "stock_condition", "rm_id");

-- CreateIndex
CREATE UNIQUE INDEX "rm_stocks_rm_id_location_id_stock_condition_period_month_key" ON "rm_stocks"("rm_id", "location_id", "stock_condition", "period_month");

-- CreateIndex
CREATE INDEX "stock_movements_posting_group_id_idx" ON "stock_movements"("posting_group_id");

-- CreateIndex
CREATE INDEX "stock_movements_condition_document_id_idx" ON "stock_movements"("condition_document_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_movements_idempotency_scope_idempotency_key_key" ON "stock_movements"("idempotency_scope", "idempotency_key");

-- CreateIndex
CREATE INDEX "warehouses_stock_role_idx" ON "warehouses"("stock_role");

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_condition_document_id_fkey" FOREIGN KEY ("condition_document_id") REFERENCES "stock_condition_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_condition_documents" ADD CONSTRAINT "stock_condition_documents_reversal_of_id_fkey" FOREIGN KEY ("reversal_of_id") REFERENCES "stock_condition_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_document_attachments" ADD CONSTRAINT "stock_document_attachments_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "stock_condition_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Condition rules (database guard; the shared contract and services repeat these rules).
ALTER TABLE "rm_stocks" ADD CONSTRAINT "rm_stocks_qty_nonnegative_check" CHECK ("qty" >= 0);
ALTER TABLE "fg_stocks" ADD CONSTRAINT "fg_stocks_qty_nonnegative_check" CHECK ("qty" >= 0);
ALTER TABLE "fg_stocks" ADD CONSTRAINT "fg_stocks_condition_check" CHECK ("stock_condition" <> 'HOLD');
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_fg_condition_check"
    CHECK ("entity_type" <> 'FG' OR "stock_condition" <> 'HOLD');
ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_qc_incoming_type_check"
    CHECK ("stock_role" <> 'QC_INCOMING' OR COALESCE('RAW_MATERIAL'::"WarehouseType" = ANY ("type"), false));
ALTER TABLE "stock_condition_documents" ADD CONSTRAINT "stock_condition_documents_version_positive_check" CHECK ("version" > 0);
ALTER TABLE "stock_condition_documents" ADD CONSTRAINT "stock_condition_documents_qty_positive_check" CHECK ("qty" > 0);
ALTER TABLE "stock_condition_documents" ADD CONSTRAINT "stock_condition_documents_conditions_check"
    CHECK ("from_condition" <> "to_condition");
ALTER TABLE "stock_condition_documents" ADD CONSTRAINT "stock_condition_documents_fg_condition_check"
    CHECK ("entity_type" <> 'FG' OR ("from_condition" <> 'HOLD' AND "to_condition" <> 'HOLD'));
ALTER TABLE "stock_condition_documents" ADD CONSTRAINT "stock_condition_documents_fg_qty_integer_check"
    CHECK ("entity_type" <> 'FG' OR "qty" = trunc("qty"));
ALTER TABLE "stock_condition_documents" ADD CONSTRAINT "stock_condition_documents_reversal_check"
    CHECK (("operation" = 'REVERSAL') = ("reversal_of_id" IS NOT NULL));
ALTER TABLE "stock_document_attachments" ADD CONSTRAINT "stock_document_attachments_size_check"
    CHECK ("size_bytes" BETWEEN 1 AND 52428800);
