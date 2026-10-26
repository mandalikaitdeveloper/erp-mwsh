-- CreateEnum
CREATE TYPE "IntegrationStockDocumentKind" AS ENUM ('sale', 'refund', 'transfer_out', 'transfer_in', 'transfer_cancel', 'receipt', 'adjust', 'count', 'opening', 'write_off');

-- CreateTable
CREATE TABLE "integration_stock_documents" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "document_id" UUID NOT NULL,
    "kind" "IntegrationStockDocumentKind" NOT NULL,
    "outlet_id" VARCHAR(36) NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "recorded_at" TIMESTAMP(3),
    "period_month" DATE NOT NULL,
    "ref_type" VARCHAR(50),
    "ref_id" VARCHAR(100),
    "ref_number" VARCHAR(100),
    "part_index" INTEGER,
    "part_count" INTEGER,
    "source" JSONB,
    "lines" JSONB NOT NULL,
    "tenders" JSONB,
    "customer_ref" VARCHAR(100),
    "request_hash" CHAR(64) NOT NULL,
    "posting_group_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integration_stock_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "integration_stock_documents_posting_group_id_key" ON "integration_stock_documents"("posting_group_id");

-- CreateIndex
CREATE INDEX "integration_stock_documents_outlet_id_occurred_at_idx" ON "integration_stock_documents"("outlet_id", "occurred_at");

-- CreateIndex
CREATE INDEX "integration_stock_documents_client_id_created_at_idx" ON "integration_stock_documents"("client_id", "created_at");

-- CreateIndex
CREATE INDEX "integration_stock_documents_ref_type_ref_id_idx" ON "integration_stock_documents"("ref_type", "ref_id");

-- CreateIndex
CREATE UNIQUE INDEX "integration_stock_documents_client_id_document_id_key" ON "integration_stock_documents"("client_id", "document_id");

-- AddForeignKey
ALTER TABLE "integration_stock_documents" ADD CONSTRAINT "integration_stock_documents_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "integration_clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A split document names its part inside the part count.
ALTER TABLE "integration_stock_documents" ADD CONSTRAINT "integration_stock_documents_part_check" CHECK ("part_index" <= "part_count");

-- An integration client posts sales before its stock is known, so a GOOD balance may go negative.
-- Every other condition stays non-negative (docs/modules/integration/stock-document/data.md).
ALTER TABLE "fg_stocks" DROP CONSTRAINT "fg_stocks_qty_nonnegative_check";
ALTER TABLE "fg_stocks" ADD CONSTRAINT "fg_stocks_qty_nonnegative_check" CHECK ("qty" >= 0 OR "stock_condition" = 'GOOD');
