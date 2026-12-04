-- DropForeignKey
ALTER TABLE "stock_opname_items" DROP CONSTRAINT "stock_opname_items_stock_opname_id_fkey";

-- The generated DROP INDEX lines of prqc_reject_replace_one_per_followup, prqc_reject_replace_reversal_one_per_followup,
-- and stock_opnames_one_active_per_warehouse were removed by hand: Prisma cannot express these partial indexes (L014).

-- AlterTable
ALTER TABLE "item_stock_movements" ADD COLUMN     "stock_opname_id" UUID;

-- AlterTable
ALTER TABLE "stock_opname_items" ADD COLUMN     "add_idempotency_key" UUID,
ADD COLUMN     "add_request_hash" VARCHAR(64),
ADD COLUMN     "initial_counted_qty" DECIMAL(18,2),
ADD COLUMN     "item_id" TEXT,
ADD COLUMN     "item_type" "ItemType",
ADD COLUMN     "stock_domain" "StockDomain" NOT NULL DEFAULT 'LEGACY',
ALTER COLUMN "entity_type" DROP NOT NULL,
ALTER COLUMN "entity_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "stock_opnames" ADD COLUMN     "stock_domain" "StockDomain" NOT NULL DEFAULT 'LEGACY',
ALTER COLUMN "stock_period" DROP NOT NULL;

-- CreateTable
CREATE TABLE "stock_opname_count_corrections" (
    "id" UUID NOT NULL,
    "stock_opname_id" UUID NOT NULL,
    "stock_opname_item_id" UUID NOT NULL,
    "before_qty" DECIMAL(18,2) NOT NULL,
    "corrected_qty" DECIMAL(18,2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "actor_id" TEXT NOT NULL,
    "actor_email" VARCHAR(100) NOT NULL,
    "actor_name" VARCHAR(255) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_opname_count_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_opname_count_corrections_stock_opname_id_created_at_i_idx" ON "stock_opname_count_corrections"("stock_opname_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "stock_opname_count_corrections_stock_opname_item_id_created_idx" ON "stock_opname_count_corrections"("stock_opname_item_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_opname_count_corrections_actor_id_idx" ON "stock_opname_count_corrections"("actor_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_opname_count_corrections_idempotency_key_stock_opname_key" ON "stock_opname_count_corrections"("idempotency_key", "stock_opname_item_id");

-- CreateIndex
CREATE INDEX "item_stock_movements_stock_opname_id_idx" ON "item_stock_movements"("stock_opname_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_opname_items_add_idempotency_key_key" ON "stock_opname_items"("add_idempotency_key");

-- CreateIndex
CREATE INDEX "stock_opname_items_item_id_idx" ON "stock_opname_items"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_opname_items_stock_opname_id_item_id_key" ON "stock_opname_items"("stock_opname_id", "item_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_opnames_id_stock_domain_key" ON "stock_opnames"("id", "stock_domain");

-- AddForeignKey
ALTER TABLE "stock_opname_items" ADD CONSTRAINT "stock_opname_items_stock_opname_id_stock_domain_fkey" FOREIGN KEY ("stock_opname_id", "stock_domain") REFERENCES "stock_opnames"("id", "stock_domain") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "stock_opname_items" ADD CONSTRAINT "stock_opname_items_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "stock_opname_count_corrections" ADD CONSTRAINT "stock_opname_count_corrections_stock_opname_id_fkey" FOREIGN KEY ("stock_opname_id") REFERENCES "stock_opnames"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_opname_count_corrections" ADD CONSTRAINT "stock_opname_count_corrections_stock_opname_item_id_fkey" FOREIGN KEY ("stock_opname_item_id") REFERENCES "stock_opname_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_opname_count_corrections" ADD CONSTRAINT "stock_opname_count_corrections_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_stock_opname_id_fkey" FOREIGN KEY ("stock_opname_id") REFERENCES "stock_opnames"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Hand-written SQL (D13). Prisma cannot express CHECK constraints.
-- Existing rows keep LEGACY through the column default and keep stock_period, entity_type, and entity_id, so every CHECK below passes for them.

-- stock-opname data.md → S7c2, "Header": a LEGACY opname has a stock_period and an ITEM opname has none.
ALTER TABLE "stock_opnames" ADD CONSTRAINT "stock_opnames_period_domain_check" CHECK (
    ("stock_domain" = 'LEGACY') = ("stock_period" IS NOT NULL));

-- stock-opname data.md → S7c2, "Lines": exactly one identity family per line, matched to the domain (L261).
-- LEGACY: entity_type and entity_id are set, item_id and item_type are null. ITEM: the reverse.
ALTER TABLE "stock_opname_items" ADD CONSTRAINT "stock_opname_items_identity_check" CHECK (
    ("stock_domain" = 'LEGACY' AND "entity_type" IS NOT NULL AND "entity_id" IS NOT NULL AND "item_id" IS NULL AND "item_type" IS NULL)
    OR ("stock_domain" = 'ITEM' AND "item_id" IS NOT NULL AND "item_type" IS NOT NULL AND "entity_type" IS NULL AND "entity_id" IS NULL));

-- stock-opname data.md → S7c2, "Lines": the quantity CHECKs of 20261122160000_stock_opname are recreated (L261).
-- Same rules (not negative, two decimals, whole numbers unless RM). The RM test reads the identity family that is set.
ALTER TABLE "stock_opname_items" DROP CONSTRAINT "stock_opname_items_system_qty_check";
ALTER TABLE "stock_opname_items" ADD CONSTRAINT "stock_opname_items_system_qty_check" CHECK (
    "system_qty" >= 0
    AND (COALESCE("entity_type"::text, "item_type"::text) = 'RM' OR "system_qty" = round("system_qty", 0))
    AND "system_qty" = round("system_qty", 2));

ALTER TABLE "stock_opname_items" DROP CONSTRAINT "stock_opname_items_counted_qty_check";
ALTER TABLE "stock_opname_items" ADD CONSTRAINT "stock_opname_items_counted_qty_check" CHECK (
    "counted_qty" IS NULL
    OR ("counted_qty" >= 0
        AND (COALESCE("entity_type"::text, "item_type"::text) = 'RM' OR "counted_qty" = round("counted_qty", 0))
        AND "counted_qty" = round("counted_qty", 2)));

-- stock-opname data.md → S7c2, "Lines": initial_counted_qty has the scale of the count.
ALTER TABLE "stock_opname_items" ADD CONSTRAINT "stock_opname_items_initial_counted_qty_check" CHECK (
    "initial_counted_qty" IS NULL
    OR ("initial_counted_qty" >= 0
        AND (COALESCE("entity_type"::text, "item_type"::text) = 'RM' OR "initial_counted_qty" = round("initial_counted_qty", 0))
        AND "initial_counted_qty" = round("initial_counted_qty", 2)));

-- stock-opname data.md → S7c2, "Corrections": a correction changes the count, and both values are not negative.
-- The FG whole-number rule needs the item type of the line, so the shared schema and the service enforce it.
ALTER TABLE "stock_opname_count_corrections" ADD CONSTRAINT "stock_opname_count_corrections_qty_check" CHECK (
    "before_qty" >= 0 AND "corrected_qty" >= 0 AND "corrected_qty" <> "before_qty");

-- item-stock data.md → S7c2, "CHECK of one document link": at most one of three links replaces the two-way CHECK of S7c1.
ALTER TABLE "item_stock_movements" DROP CONSTRAINT "item_stock_movements_transfer_document_check";
ALTER TABLE "item_stock_movements" ADD CONSTRAINT "item_stock_movements_one_document_check" CHECK (
    num_nonnulls("condition_document_id", "stock_transfer_id", "stock_opname_id") <= 1);
