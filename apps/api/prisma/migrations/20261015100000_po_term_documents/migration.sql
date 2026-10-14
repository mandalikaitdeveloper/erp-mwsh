-- CreateEnum
CREATE TYPE "PurchaseOrderTermDocumentType" AS ENUM ('SUPPLIER_INVOICE', 'PAYMENT_PROOF', 'OTHER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'PAYMENT_TERM_DOCUMENT_ADDED';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'PAYMENT_TERM_DOCUMENT_REMOVED';

-- CreateTable
CREATE TABLE "purchase_order_payment_term_documents" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "po_id" TEXT NOT NULL,
    "term_slug" VARCHAR(255) NOT NULL,
    "document_type" "PurchaseOrderTermDocumentType" NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "file_key" VARCHAR(255) NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "uploaded_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),
    "deleted_by" VARCHAR(100),
    "delete_reason" VARCHAR(500),

    CONSTRAINT "purchase_order_payment_term_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_payment_term_documents_slug_key" ON "purchase_order_payment_term_documents"("slug");

-- CreateIndex
CREATE INDEX "purchase_order_payment_term_documents_po_id_term_slug_delet_idx" ON "purchase_order_payment_term_documents"("po_id", "term_slug", "deleted_at");

-- AddForeignKey
ALTER TABLE "purchase_order_payment_term_documents" ADD CONSTRAINT "purchase_order_payment_term_documents_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
