-- CreateEnum
CREATE TYPE "StockOpnameStatus" AS ENUM ('PLANNED', 'COUNTING', 'COUNTED', 'WAITING_APPROVAL', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "StockOpnameDecisionType" AS ENUM ('APPROVE', 'RETURN');

-- AlterEnum
ALTER TYPE "StockDocumentSequenceType" ADD VALUE 'SO';

-- AlterTable
ALTER TABLE "warehouses" ADD COLUMN     "opname_tolerance_pct" DECIMAL(5,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "stock_opnames" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "document_number" VARCHAR(30) NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "status" "StockOpnameStatus" NOT NULL DEFAULT 'PLANNED',
    "scheduled_on" DATE NOT NULL,
    "stock_period" DATE NOT NULL,
    "count_month" DATE,
    "count_round" INTEGER NOT NULL DEFAULT 1,
    "tolerance_pct" DECIMAL(5,2) NOT NULL,
    "pj_account_id" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "started_by_id" TEXT,
    "started_at" TIMESTAMP(3),
    "finished_at" TIMESTAMP(3),
    "posted_by_id" TEXT,
    "posted_at" TIMESTAMP(3),
    "posting_group_id" UUID,
    "cancelled_by_id" TEXT,
    "cancelled_at" TIMESTAMP(3),
    "cancel_reason" VARCHAR(500),
    "create_idempotency_key" UUID NOT NULL,
    "create_request_hash" VARCHAR(64) NOT NULL,
    "post_idempotency_key" UUID,
    "post_request_hash" VARCHAR(64),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_opnames_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_opname_items" (
    "id" UUID NOT NULL,
    "stock_opname_id" UUID NOT NULL,
    "entity_type" "MovementEntityType" NOT NULL,
    "entity_id" VARCHAR(36) NOT NULL,
    "system_qty" DECIMAL(18,2) NOT NULL,
    "counted_qty" DECIMAL(18,2),
    "counted_by_id" TEXT,
    "counted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_opname_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_opname_decisions" (
    "id" UUID NOT NULL,
    "stock_opname_id" UUID NOT NULL,
    "type" "StockOpnameDecisionType" NOT NULL,
    "round" INTEGER NOT NULL,
    "note" VARCHAR(500),
    "decided_by_id" TEXT NOT NULL,
    "decided_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_opname_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stock_opnames_slug_key" ON "stock_opnames"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "stock_opnames_document_number_key" ON "stock_opnames"("document_number");

-- CreateIndex
CREATE UNIQUE INDEX "stock_opnames_posting_group_id_key" ON "stock_opnames"("posting_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_opnames_create_idempotency_key_key" ON "stock_opnames"("create_idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "stock_opnames_post_idempotency_key_key" ON "stock_opnames"("post_idempotency_key");

-- CreateIndex
CREATE INDEX "stock_opnames_warehouse_id_status_idx" ON "stock_opnames"("warehouse_id", "status");

-- CreateIndex
CREATE INDEX "stock_opnames_status_updated_at_idx" ON "stock_opnames"("status", "updated_at");

-- CreateIndex
CREATE INDEX "stock_opnames_stock_period_idx" ON "stock_opnames"("stock_period");

-- CreateIndex
CREATE INDEX "stock_opnames_pj_account_id_idx" ON "stock_opnames"("pj_account_id");

-- CreateIndex
CREATE INDEX "stock_opnames_created_by_id_idx" ON "stock_opnames"("created_by_id");

-- CreateIndex
CREATE INDEX "stock_opnames_started_by_id_idx" ON "stock_opnames"("started_by_id");

-- CreateIndex
CREATE INDEX "stock_opnames_posted_by_id_idx" ON "stock_opnames"("posted_by_id");

-- CreateIndex
CREATE INDEX "stock_opnames_cancelled_by_id_idx" ON "stock_opnames"("cancelled_by_id");

-- CreateIndex
CREATE INDEX "stock_opname_items_stock_opname_id_counted_qty_idx" ON "stock_opname_items"("stock_opname_id", "counted_qty");

-- CreateIndex
CREATE INDEX "stock_opname_items_counted_by_id_idx" ON "stock_opname_items"("counted_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_opname_items_stock_opname_id_entity_type_entity_id_key" ON "stock_opname_items"("stock_opname_id", "entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "stock_opname_decisions_stock_opname_id_decided_at_idx" ON "stock_opname_decisions"("stock_opname_id", "decided_at");

-- CreateIndex
CREATE INDEX "stock_opname_decisions_decided_by_id_idx" ON "stock_opname_decisions"("decided_by_id");

-- AddForeignKey
ALTER TABLE "stock_opnames" ADD CONSTRAINT "stock_opnames_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_opnames" ADD CONSTRAINT "stock_opnames_pj_account_id_fkey" FOREIGN KEY ("pj_account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_opnames" ADD CONSTRAINT "stock_opnames_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_opnames" ADD CONSTRAINT "stock_opnames_started_by_id_fkey" FOREIGN KEY ("started_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_opnames" ADD CONSTRAINT "stock_opnames_posted_by_id_fkey" FOREIGN KEY ("posted_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_opnames" ADD CONSTRAINT "stock_opnames_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_opname_items" ADD CONSTRAINT "stock_opname_items_stock_opname_id_fkey" FOREIGN KEY ("stock_opname_id") REFERENCES "stock_opnames"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_opname_items" ADD CONSTRAINT "stock_opname_items_counted_by_id_fkey" FOREIGN KEY ("counted_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_opname_decisions" ADD CONSTRAINT "stock_opname_decisions_stock_opname_id_fkey" FOREIGN KEY ("stock_opname_id") REFERENCES "stock_opnames"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_opname_decisions" ADD CONSTRAINT "stock_opname_decisions_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- Hand-written (Prisma cannot declare them). Plan N1, data.md -> Models.

-- One active opname per Warehouse (BR6). A PLANNED plan is not active.
CREATE UNIQUE INDEX "stock_opnames_one_active_per_warehouse" ON "stock_opnames"("warehouse_id")
    WHERE "status" IN ('COUNTING', 'COUNTED', 'WAITING_APPROVAL');

-- Tolerance percent of a Warehouse (BR24).
ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_opname_tolerance_pct_check"
    CHECK ("opname_tolerance_pct" BETWEEN 0 AND 100);

-- Quantities (BR12): never negative; FG whole numbers, RM at most two decimals (D13, L116).
ALTER TABLE "stock_opname_items" ADD CONSTRAINT "stock_opname_items_system_qty_check"
    CHECK ("system_qty" >= 0 AND ("entity_type" = 'RM' OR "system_qty" = round("system_qty", 0)) AND "system_qty" = round("system_qty", 2));
ALTER TABLE "stock_opname_items" ADD CONSTRAINT "stock_opname_items_counted_qty_check"
    CHECK ("counted_qty" IS NULL OR ("counted_qty" >= 0 AND ("entity_type" = 'RM' OR "counted_qty" = round("counted_qty", 0)) AND "counted_qty" = round("counted_qty", 2)));

-- A return keeps its note (BR18, BR19). Blank means only whitespace (L131).
ALTER TABLE "stock_opname_decisions" ADD CONSTRAINT "stock_opname_decisions_return_note_check"
    CHECK ("type" <> 'RETURN' OR ("note" IS NOT NULL AND "note" ~ '[^[:space:]]'));
