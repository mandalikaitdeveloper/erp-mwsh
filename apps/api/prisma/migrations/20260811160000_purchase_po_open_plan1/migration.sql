-- CreateEnum
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PurchaseOrderSource" AS ENUM ('FORECAST_WORK_ORDER', 'MANUAL', 'MIXED');

-- CreateEnum
CREATE TYPE "PurchaseOrderChangeType" AS ENUM ('ORDERED', 'AMENDED', 'REMAINDER_CANCELLED');

-- CreateEnum
CREATE TYPE "PurchaseReceiptType" AS ENUM ('RECEIPT', 'REVERSAL');

-- CreateEnum
CREATE TYPE "PurchaseDocumentType" AS ENUM ('PO', 'RECEIPT');

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "po_number" VARCHAR(20),
    "supplier_id" INTEGER NOT NULL,
    "source" "PurchaseOrderSource" NOT NULL,
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "currency" "SupplierCurrency" NOT NULL,
    "exchange_rate" DECIMAL(18,6) NOT NULL,
    "exchange_rate_date" DATE,
    "version" INTEGER NOT NULL DEFAULT 1,
    "po_date" DATE NOT NULL,
    "expected_delivery_date" DATE,
    "notes" TEXT,
    "total_amount" DECIMAL(18,2) NOT NULL,
    "total_amount_idr" DECIMAL(18,2) NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100) NOT NULL,
    "ordered_by" VARCHAR(100),
    "ordered_at" TIMESTAMP(3),
    "cancelled_by" VARCHAR(100),
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "po_id" TEXT NOT NULL,
    "rm_id" VARCHAR(36) NOT NULL,
    "rm_code_snapshot" VARCHAR(50),
    "rm_name_snapshot" VARCHAR(255) NOT NULL,
    "rm_uom_snapshot" VARCHAR(100),
    "ordered_qty" DECIMAL(18,2) NOT NULL,
    "cancelled_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "manual_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "unit_price" DECIMAL(18,2) NOT NULL,
    "expected_delivery_date" DATE,
    "notes" TEXT,
    "override_reason" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "po_work_order_allocations" (
    "id" TEXT NOT NULL,
    "work_order_id" INTEGER NOT NULL,
    "po_item_id" TEXT NOT NULL,
    "allocated_qty" DECIMAL(18,2) NOT NULL,
    "cancelled_qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "po_work_order_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_changes" (
    "id" TEXT NOT NULL,
    "po_id" TEXT NOT NULL,
    "po_item_id" TEXT,
    "type" "PurchaseOrderChangeType" NOT NULL,
    "reason" VARCHAR(500),
    "before" JSONB NOT NULL,
    "after" JSONB NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_order_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_receipts" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "receipt_number" VARCHAR(20) NOT NULL,
    "po_id" TEXT NOT NULL,
    "warehouse_id" VARCHAR(255) NOT NULL,
    "type" "PurchaseReceiptType" NOT NULL,
    "receipt_date" DATE NOT NULL,
    "original_receipt_date" DATE,
    "original_period_month" DATE,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "po_version" INTEGER NOT NULL,
    "notes" TEXT,
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_receipt_items" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "receipt_id" TEXT NOT NULL,
    "po_item_id" TEXT NOT NULL,
    "type" "PurchaseReceiptType" NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL,
    "over_receipt_reason" VARCHAR(500),
    "reversal_of_item_id" TEXT,
    "reversal_reason" VARCHAR(500),
    "stock_movement_id" INTEGER NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_receipt_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_document_sequences" (
    "document_type" "PurchaseDocumentType" NOT NULL,
    "period_key" VARCHAR(6) NOT NULL,
    "next_value" INTEGER NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_document_sequences_pkey" PRIMARY KEY ("document_type", "period_key")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_slug_key" ON "purchase_orders"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_po_number_key" ON "purchase_orders"("po_number");

-- CreateIndex
CREATE INDEX "purchase_orders_status_po_date_idx" ON "purchase_orders"("status", "po_date");

-- CreateIndex
CREATE INDEX "purchase_orders_supplier_id_po_date_idx" ON "purchase_orders"("supplier_id", "po_date");

-- CreateIndex
CREATE INDEX "purchase_orders_created_at_idx" ON "purchase_orders"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_items_slug_key" ON "purchase_order_items"("slug");

-- CreateIndex
CREATE INDEX "purchase_order_items_po_id_idx" ON "purchase_order_items"("po_id");

-- CreateIndex
CREATE INDEX "purchase_order_items_rm_id_po_id_idx" ON "purchase_order_items"("rm_id", "po_id");

-- CreateIndex
CREATE INDEX "purchase_order_items_rm_id_idx" ON "purchase_order_items"("rm_id");

-- CreateIndex
CREATE UNIQUE INDEX "po_work_order_allocations_work_order_id_po_item_id_key" ON "po_work_order_allocations"("work_order_id", "po_item_id");

-- CreateIndex
CREATE INDEX "po_work_order_allocations_work_order_id_idx" ON "po_work_order_allocations"("work_order_id");

-- CreateIndex
CREATE INDEX "po_work_order_allocations_po_item_id_idx" ON "po_work_order_allocations"("po_item_id");

-- CreateIndex
CREATE INDEX "purchase_order_changes_po_id_created_at_idx" ON "purchase_order_changes"("po_id", "created_at");

-- CreateIndex
CREATE INDEX "purchase_order_changes_po_item_id_created_at_idx" ON "purchase_order_changes"("po_item_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipts_slug_key" ON "purchase_receipts"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipts_receipt_number_key" ON "purchase_receipts"("receipt_number");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipt_po_idempotency_unique" ON "purchase_receipts"("po_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "purchase_receipts_po_id_receipt_date_idx" ON "purchase_receipts"("po_id", "receipt_date");

-- CreateIndex
CREATE INDEX "purchase_receipts_warehouse_id_receipt_date_idx" ON "purchase_receipts"("warehouse_id", "receipt_date");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipt_items_slug_key" ON "purchase_receipt_items"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipt_items_reversal_of_item_id_key" ON "purchase_receipt_items"("reversal_of_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipt_items_stock_movement_id_key" ON "purchase_receipt_items"("stock_movement_id");

-- CreateIndex
CREATE INDEX "purchase_receipt_items_po_item_id_idx" ON "purchase_receipt_items"("po_item_id");

-- CreateIndex
CREATE INDEX "purchase_receipt_items_receipt_id_idx" ON "purchase_receipt_items"("receipt_id");

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "po_work_order_allocations" ADD CONSTRAINT "po_work_order_allocations_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "rm_work_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "po_work_order_allocations" ADD CONSTRAINT "po_work_order_allocations_po_item_id_fkey" FOREIGN KEY ("po_item_id") REFERENCES "purchase_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_changes" ADD CONSTRAINT "purchase_order_changes_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_changes" ADD CONSTRAINT "purchase_order_changes_po_item_id_fkey" FOREIGN KEY ("po_item_id") REFERENCES "purchase_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "purchase_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_po_item_id_fkey" FOREIGN KEY ("po_item_id") REFERENCES "purchase_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_reversal_of_item_id_fkey" FOREIGN KEY ("reversal_of_item_id") REFERENCES "purchase_receipt_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_stock_movement_id_fkey" FOREIGN KEY ("stock_movement_id") REFERENCES "stock_movements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Harden Work Order FK: historical Purchase allocations make Work Orders source records
ALTER TABLE "rm_work_orders" DROP CONSTRAINT "rm_work_orders_rm_id_fkey";

ALTER TABLE "rm_work_orders" ADD CONSTRAINT "rm_work_orders_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_version_check" CHECK ("version" >= 1);

ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_quantity_check" CHECK (
  "ordered_qty" > 0 AND "cancelled_qty" >= 0 AND "cancelled_qty" <= "ordered_qty"
  AND "manual_qty" >= 0 AND "manual_qty" <= "ordered_qty" AND "unit_price" > 0
);

ALTER TABLE "po_work_order_allocations" ADD CONSTRAINT "po_work_order_allocations_quantity_check" CHECK (
  "allocated_qty" > 0 AND "cancelled_qty" >= 0 AND "cancelled_qty" <= "allocated_qty"
);

ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_quantity_check" CHECK ("qty" > 0);

ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_po_version_check" CHECK ("po_version" >= 1);

ALTER TABLE "purchase_document_sequences" ADD CONSTRAINT "purchase_document_sequences_next_value_check"
CHECK ("next_value" BETWEEN 1 AND 10000);