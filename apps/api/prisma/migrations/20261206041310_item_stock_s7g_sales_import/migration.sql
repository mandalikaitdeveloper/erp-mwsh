-- CreateEnum
CREATE TYPE "ItemStockSalesImportStatus" AS ENUM ('POSTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "item_stock_movements" ADD COLUMN     "sales_import_id" UUID;

-- CreateTable
CREATE TABLE "item_stock_sales_imports" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "document_number" VARCHAR(30) NOT NULL,
    "sales_date" DATE NOT NULL,
    "status" "ItemStockSalesImportStatus" NOT NULL DEFAULT 'POSTED',
    "original_filename" VARCHAR(255) NOT NULL,
    "outlet_count" INTEGER NOT NULL,
    "line_count" INTEGER NOT NULL,
    "sales_qty" DECIMAL(18,2) NOT NULL,
    "customer_return_qty" DECIMAL(18,2) NOT NULL,
    "created_by" VARCHAR(100) NOT NULL,
    "posted_at" TIMESTAMP(3) NOT NULL,
    "cancelled_by" VARCHAR(100),
    "cancelled_at" TIMESTAMP(3),
    "cancel_reason" VARCHAR(500),
    "cancel_posting_group_id" UUID,
    "cancel_idempotency_scope" VARCHAR(64),
    "cancel_idempotency_key" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_stock_sales_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_stock_sales_import_outlets" (
    "import_id" UUID NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "sales_date" DATE NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_stock_sales_import_outlets_pkey" PRIMARY KEY ("import_id","outlet_id")
);

-- CreateTable
CREATE TABLE "item_stock_sales_import_lines" (
    "id" UUID NOT NULL,
    "import_id" UUID NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "item_type" "ItemType" NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_stock_sales_import_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_sales_imports_slug_key" ON "item_stock_sales_imports"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_sales_imports_document_number_key" ON "item_stock_sales_imports"("document_number");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_sales_imports_cancel_posting_group_id_key" ON "item_stock_sales_imports"("cancel_posting_group_id");

-- CreateIndex
CREATE INDEX "item_stock_sales_imports_sales_date_created_at_idx" ON "item_stock_sales_imports"("sales_date", "created_at");

-- CreateIndex
CREATE INDEX "item_stock_sales_imports_status_sales_date_idx" ON "item_stock_sales_imports"("status", "sales_date");

-- CreateIndex
CREATE INDEX "item_stock_sales_imports_created_at_idx" ON "item_stock_sales_imports"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_sales_imports_id_sales_date_key" ON "item_stock_sales_imports"("id", "sales_date");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_sales_imports_cancel_idempotency_key" ON "item_stock_sales_imports"("cancel_idempotency_scope", "cancel_idempotency_key");

-- CreateIndex
CREATE INDEX "item_stock_sales_import_outlets_outlet_id_sales_date_idx" ON "item_stock_sales_import_outlets"("outlet_id", "sales_date");

-- CreateIndex
CREATE INDEX "item_stock_sales_import_lines_import_id_outlet_id_idx" ON "item_stock_sales_import_lines"("import_id", "outlet_id");

-- CreateIndex
CREATE INDEX "item_stock_sales_import_lines_item_id_idx" ON "item_stock_sales_import_lines"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_stock_sales_import_lines_import_id_outlet_id_item_id_key" ON "item_stock_sales_import_lines"("import_id", "outlet_id", "item_id");

-- CreateIndex
CREATE INDEX "item_stock_movements_sales_import_id_idx" ON "item_stock_movements"("sales_import_id");

-- AddForeignKey
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_sales_import_id_fkey" FOREIGN KEY ("sales_import_id") REFERENCES "item_stock_sales_imports"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_stock_sales_import_outlets" ADD CONSTRAINT "item_stock_sales_import_outlets_import_id_sales_date_fkey" FOREIGN KEY ("import_id", "sales_date") REFERENCES "item_stock_sales_imports"("id", "sales_date") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_stock_sales_import_outlets" ADD CONSTRAINT "item_stock_sales_import_outlets_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_stock_sales_import_lines" ADD CONSTRAINT "item_stock_sales_import_lines_import_id_outlet_id_fkey" FOREIGN KEY ("import_id", "outlet_id") REFERENCES "item_stock_sales_import_outlets"("import_id", "outlet_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_stock_sales_import_lines" ADD CONSTRAINT "item_stock_sales_import_lines_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Hand-written SQL (D13, data.md → S7g → New CHECKs). Prisma cannot write these.
-- BR92: one active import per outlet and sales date. The cancel transaction sets is_active = false (service rule, BR93).
CREATE UNIQUE INDEX "item_stock_sales_import_outlets_active_key"
  ON "item_stock_sales_import_outlets"("outlet_id", "sales_date") WHERE "is_active";

-- BR93: the cancel fields are all null when POSTED and all set when CANCELLED.
ALTER TABLE "item_stock_sales_imports" ADD CONSTRAINT "item_stock_sales_imports_status_check" CHECK (
  ("status" = 'POSTED' AND num_nulls("cancelled_at", "cancelled_by", "cancel_reason", "cancel_posting_group_id", "cancel_idempotency_scope", "cancel_idempotency_key") = 6)
  OR ("status" = 'CANCELLED' AND num_nonnulls("cancelled_at", "cancelled_by", "cancel_reason", "cancel_posting_group_id", "cancel_idempotency_scope", "cancel_idempotency_key") = 6)
);

ALTER TABLE "item_stock_sales_imports" ADD CONSTRAINT "item_stock_sales_imports_totals_check" CHECK (
  "sales_qty" >= 0 AND "customer_return_qty" >= 0 AND "outlet_count" > 0 AND "line_count" > 0
);

-- BR89, BR90: a line is a non-zero whole FG quantity.
ALTER TABLE "item_stock_sales_import_lines" ADD CONSTRAINT "item_stock_sales_import_lines_qty_check" CHECK (
  "qty" <> 0 AND "qty" = trunc("qty") AND "item_type" = 'FG'
);

-- BR90: a movement names at most one document. Present text: 20261205100100_item_stock_s7e_documents (L261).
ALTER TABLE "item_stock_movements" DROP CONSTRAINT "item_stock_movements_one_document_check";
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_one_document_check" CHECK (
  num_nonnulls("condition_document_id", "stock_transfer_id", "stock_opname_id", "outlet_return_id", "disposal_id", "sales_import_id") <= 1
);

-- BR90: a sales import movement posts at an outlet, in GOOD or RETURN.
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_sales_import_check" CHECK (
  "sales_import_id" IS NULL OR ("outlet_id" IS NOT NULL AND "stock_condition" IN ('GOOD', 'RETURN'))
);
