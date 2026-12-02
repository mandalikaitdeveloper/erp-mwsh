-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "StockDocumentSequenceType" ADD VALUE 'IRJ';
ALTER TYPE "StockDocumentSequenceType" ADD VALUE 'IRR';

-- AlterTable
ALTER TABLE "item_stock_movements" ADD COLUMN     "condition_document_id" UUID;

-- CreateTable
CREATE TABLE "item_stock_condition_documents" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "document_number" VARCHAR(30) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "ConditionDocumentStatus" NOT NULL DEFAULT 'POSTED',
    "operation" "ConditionDocumentOperation" NOT NULL,
    "item_id" TEXT NOT NULL,
    "item_type" "ItemType" NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "from_condition" "StockCondition" NOT NULL,
    "to_condition" "StockCondition" NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL,
    "occurred_on" DATE NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "notes" VARCHAR(2000),
    "idempotency_scope" VARCHAR(64) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "reversal_of_id" UUID,
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_stock_condition_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_stock_document_attachments" (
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

    CONSTRAINT "item_stock_document_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_condition_documents_slug_key" ON "item_stock_condition_documents"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_condition_documents_document_number_key" ON "item_stock_condition_documents"("document_number");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_condition_documents_reversal_of_id_key" ON "item_stock_condition_documents"("reversal_of_id");

-- CreateIndex
CREATE INDEX "item_stock_condition_documents_item_id_idx" ON "item_stock_condition_documents"("item_id");

-- CreateIndex
CREATE INDEX "item_stock_condition_documents_warehouse_id_created_at_idx" ON "item_stock_condition_documents"("warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "item_stock_condition_documents_status_created_at_idx" ON "item_stock_condition_documents"("status", "created_at");

-- CreateIndex
CREATE INDEX "item_stock_condition_documents_created_at_idx" ON "item_stock_condition_documents"("created_at");

-- CreateIndex
CREATE INDEX "item_stock_condition_documents_occurred_on_idx" ON "item_stock_condition_documents"("occurred_on");

-- CreateIndex
CREATE INDEX "item_stock_cd_number_trgm_idx" ON "item_stock_condition_documents" USING GIN ("document_number" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_condition_documents_idempotency_key" ON "item_stock_condition_documents"("idempotency_scope", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_document_attachments_slug_key" ON "item_stock_document_attachments"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_document_attachments_file_key_key" ON "item_stock_document_attachments"("file_key");

-- CreateIndex
CREATE INDEX "item_stock_document_attachments_document_id_created_at_idx" ON "item_stock_document_attachments"("document_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_document_attachments_document_id_idempotency_key_key" ON "item_stock_document_attachments"("document_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "item_stock_movements_condition_document_id_idx" ON "item_stock_movements"("condition_document_id");

-- AddForeignKey
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_condition_document_id_fkey" FOREIGN KEY ("condition_document_id") REFERENCES "item_stock_condition_documents"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_stock_condition_documents" ADD CONSTRAINT "item_stock_condition_documents_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_stock_condition_documents" ADD CONSTRAINT "item_stock_condition_documents_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_stock_condition_documents" ADD CONSTRAINT "item_stock_condition_documents_reversal_of_id_fkey" FOREIGN KEY ("reversal_of_id") REFERENCES "item_stock_condition_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_stock_document_attachments" ADD CONSTRAINT "item_stock_document_attachments_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "item_stock_condition_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hand-written CHECK constraints (data.md Data rules 8, 11, 12; D13). Prisma does not model CHECKs.
-- Rule 8: reject document shape.
ALTER TABLE "item_stock_condition_documents" ADD CONSTRAINT "item_stock_cd_item_type_check" CHECK (item_type = 'FG');
ALTER TABLE "item_stock_condition_documents" ADD CONSTRAINT "item_stock_cd_qty_check" CHECK (qty > 0);
ALTER TABLE "item_stock_condition_documents" ADD CONSTRAINT "item_stock_cd_whole_qty_check" CHECK (qty = trunc(qty));
ALTER TABLE "item_stock_condition_documents" ADD CONSTRAINT "item_stock_cd_direction_check" CHECK ((operation = 'RECLASSIFY' AND from_condition = 'GOOD' AND to_condition = 'REJECT') OR (operation = 'REVERSAL' AND from_condition = 'REJECT' AND to_condition = 'GOOD'));
ALTER TABLE "item_stock_condition_documents" ADD CONSTRAINT "item_stock_cd_reversal_check" CHECK ((operation = 'REVERSAL') = (reversal_of_id IS NOT NULL));
ALTER TABLE "item_stock_condition_documents" ADD CONSTRAINT "item_stock_cd_reversal_status_check" CHECK (operation = 'RECLASSIFY' OR status = 'POSTED');
ALTER TABLE "item_stock_condition_documents" ADD CONSTRAINT "item_stock_cd_version_check" CHECK (version >= 1);
ALTER TABLE "item_stock_condition_documents" ADD CONSTRAINT "item_stock_cd_reason_check" CHECK (length(btrim(reason)) > 0);

-- Rule 11: a movement of a document shares its posting group.
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_document_group_check" CHECK (condition_document_id IS NULL OR condition_document_id = posting_group_id);

-- Rule 12: attachment table.
ALTER TABLE "item_stock_document_attachments" ADD CONSTRAINT "item_stock_da_size_check" CHECK (size_bytes > 0 AND size_bytes <= 52428800);
ALTER TABLE "item_stock_document_attachments" ADD CONSTRAINT "item_stock_da_mime_check" CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp'));
ALTER TABLE "item_stock_document_attachments" ADD CONSTRAINT "item_stock_da_title_check" CHECK (length(btrim(title)) > 0);
