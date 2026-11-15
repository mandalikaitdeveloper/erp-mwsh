-- Item master tables (docs/modules/inventory/item-master/data.md; plan N2 file 1 of 3).
-- Additive only: enums, new tables, the new item_id columns, the nullable purchase_receipts.warehouse_id
-- (IM25), their indexes, FKs to the new tables, and the named CHECKs. The child FK retarget is file 3 (20261115030200_item_master_fk_retarget),
-- after the backfill (file 2). No old table, column, index, or constraint is dropped (K1, L014).

-- CreateEnum
CREATE TYPE "ItemStatus" AS ENUM ('ACTIVE', 'NEW_LAUNCHING', 'DISCONTINUE');

-- CreateEnum
CREATE TYPE "ItemLegacySource" AS ENUM ('FG', 'RM');

-- AlterTable
ALTER TABLE "stock_condition_documents" ADD COLUMN     "item_id" VARCHAR(36);

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "item_id" VARCHAR(36);

-- AlterTable (IM25: a general receipt and its reversal have no location). Additive: the column
-- only accepts more values; no row changes.
ALTER TABLE "purchase_receipts" ALTER COLUMN "warehouse_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "item_categories" (
    "id" SERIAL NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "items" (
    "id" TEXT NOT NULL,
    "sku" VARCHAR(100) NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "status" "ItemStatus" NOT NULL DEFAULT 'ACTIVE',
    "category_id" INTEGER,
    "unit_id" INTEGER,
    "is_others" BOOLEAN NOT NULL DEFAULT false,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finish_good_details" (
    "item_id" TEXT NOT NULL,
    "gender" "GENDER" NOT NULL DEFAULT 'UNISEX',
    "size_id" INTEGER,
    "description" TEXT,
    "removed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "finish_good_details_pkey" PRIMARY KEY ("item_id")
);

-- CreateTable
CREATE TABLE "raw_material_details" (
    "item_id" TEXT NOT NULL,
    "min_stock" DECIMAL(18,2),
    "removed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "raw_material_details_pkey" PRIMARY KEY ("item_id")
);

-- CreateTable
CREATE TABLE "item_legacy_refs" (
    "source_id" TEXT NOT NULL,
    "source" "ItemLegacySource" NOT NULL,
    "source_slug" VARCHAR(255) NOT NULL,
    "source_code" VARCHAR(100) NOT NULL,
    "item_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_legacy_refs_pkey" PRIMARY KEY ("source_id")
);

-- CreateTable
CREATE TABLE "item_sku_registry" (
    "sku" VARCHAR(100) NOT NULL,
    "item_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_sku_registry_pkey" PRIMARY KEY ("sku")
);

-- CreateTable
CREATE TABLE "item_catalog_tombstones" (
    "fg_id" TEXT NOT NULL,
    "sku" VARCHAR(100) NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "deleted_at" TIMESTAMP(3) NOT NULL,
    "snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_catalog_tombstones_pkey" PRIMARY KEY ("fg_id")
);

-- CreateTable
CREATE TABLE "item_stocks" (
    "id" SERIAL NOT NULL,
    "item_id" VARCHAR(36) NOT NULL,
    "location_id" VARCHAR(255) NOT NULL,
    "stock_condition" "StockCondition" NOT NULL DEFAULT 'GOOD',
    "period_month" DATE NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "qty_before" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "updated_by" VARCHAR(100),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_stocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_issuances" (
    "id" SERIAL NOT NULL,
    "item_id" VARCHAR(36) NOT NULL,
    "channel_id" INTEGER NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "locked_at" TIMESTAMP(3),
    "locked_by" VARCHAR(100),
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_issuances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "items_archive" (
    "id" TEXT NOT NULL,
    "sku" VARCHAR(100) NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "status" "ItemStatus" NOT NULL,
    "category_id" INTEGER,
    "unit_id" INTEGER,
    "is_others" BOOLEAN NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3) NOT NULL,
    "snapshot" JSONB NOT NULL,
    "archived_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "items_archive_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "item_categories_slug_key" ON "item_categories"("slug");

-- CreateIndex
CREATE INDEX "item_categories_name_idx" ON "item_categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "items_sku_key" ON "items"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "items_slug_key" ON "items"("slug");

-- CreateIndex
CREATE INDEX "items_active_updated_at_idx" ON "items"("updated_at") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE INDEX "items_name_trgm_idx" ON "items" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "items_sku_trgm_idx" ON "items" USING GIN ("sku" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "items_category_id_idx" ON "items"("category_id");

-- CreateIndex
CREATE INDEX "items_unit_id_idx" ON "items"("unit_id");

-- CreateIndex
CREATE INDEX "items_status_deleted_at_idx" ON "items"("status", "deleted_at");

-- CreateIndex
CREATE INDEX "items_is_others_deleted_at_idx" ON "items"("is_others", "deleted_at");

-- CreateIndex
CREATE INDEX "finish_good_details_size_id_idx" ON "finish_good_details"("size_id");

-- CreateIndex
CREATE INDEX "finish_good_details_gender_idx" ON "finish_good_details"("gender");

-- CreateIndex
CREATE INDEX "finish_good_details_removed_at_idx" ON "finish_good_details"("removed_at");

-- CreateIndex
CREATE INDEX "raw_material_details_removed_at_idx" ON "raw_material_details"("removed_at");

-- CreateIndex
CREATE INDEX "item_legacy_refs_item_id_idx" ON "item_legacy_refs"("item_id");

-- CreateIndex
CREATE INDEX "item_legacy_refs_source_slug_idx" ON "item_legacy_refs"("source_slug");

-- CreateIndex
CREATE UNIQUE INDEX "item_legacy_refs_source_source_slug_key" ON "item_legacy_refs"("source", "source_slug");

-- CreateIndex
CREATE INDEX "item_sku_registry_item_id_idx" ON "item_sku_registry"("item_id");

-- CreateIndex
CREATE INDEX "item_catalog_tombstones_sku_idx" ON "item_catalog_tombstones"("sku");

-- CreateIndex
CREATE INDEX "item_catalog_tombstones_sku_trgm_idx" ON "item_catalog_tombstones" USING GIN ("sku" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "item_catalog_tombstones_name_trgm_idx" ON "item_catalog_tombstones" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "item_catalog_tombstones_deleted_at_slug_idx" ON "item_catalog_tombstones"("deleted_at", "slug");

-- CreateIndex
CREATE INDEX "item_catalog_tombstones_slug_idx" ON "item_catalog_tombstones"("slug");

-- CreateIndex
CREATE INDEX "item_stocks_period_month_location_id_stock_condition_item_i_idx" ON "item_stocks"("period_month", "location_id", "stock_condition", "item_id");

-- CreateIndex
CREATE INDEX "item_stocks_period_month_item_id_idx" ON "item_stocks"("period_month", "item_id");

-- CreateIndex
CREATE INDEX "item_stocks_location_id_idx" ON "item_stocks"("location_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_stocks_item_id_location_id_stock_condition_period_mont_key" ON "item_stocks"("item_id", "location_id", "stock_condition", "period_month");

-- CreateIndex
CREATE INDEX "item_issuances_year_month_idx" ON "item_issuances"("year", "month");

-- CreateIndex
CREATE INDEX "item_issuances_channel_id_year_month_idx" ON "item_issuances"("channel_id", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "item_issuances_item_id_channel_id_year_month_key" ON "item_issuances"("item_id", "channel_id", "year", "month");

-- CreateIndex
CREATE INDEX "items_archive_archived_at_idx" ON "items_archive"("archived_at");

-- CreateIndex
CREATE INDEX "stock_condition_documents_item_id_idx" ON "stock_condition_documents"("item_id");

-- CreateIndex
CREATE INDEX "stock_movements_item_id_created_at_idx" ON "stock_movements"("item_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_movements_item_id_period_month_idx" ON "stock_movements"("item_id", "period_month");

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "item_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finish_good_details" ADD CONSTRAINT "finish_good_details_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finish_good_details" ADD CONSTRAINT "finish_good_details_size_id_fkey" FOREIGN KEY ("size_id") REFERENCES "finish_good_sizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raw_material_details" ADD CONSTRAINT "raw_material_details_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_legacy_refs" ADD CONSTRAINT "item_legacy_refs_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_stocks" ADD CONSTRAINT "item_stocks_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_issuances" ADD CONSTRAINT "item_issuances_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_issuances" ADD CONSTRAINT "item_issuances_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "issuance_channels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_condition_documents" ADD CONSTRAINT "stock_condition_documents_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Named CHECKs (data.md "Data rules", D13). Prisma does not model them; this file is their source.
-- Blank text is refused with a POSIX class, which also catches tabs and newlines (L131).
ALTER TABLE "items" ADD CONSTRAINT "items_sku_check" CHECK ("sku" ~ '[^[:space:]]');
ALTER TABLE "items" ADD CONSTRAINT "items_name_check" CHECK ("name" ~ '[^[:space:]]');

-- Only integration stock documents post a negative balance, and only in GOOD (IM11).
ALTER TABLE "item_stocks" ADD CONSTRAINT "item_stocks_qty_check" CHECK ("qty" >= 0 OR "stock_condition" = 'GOOD');

ALTER TABLE "item_issuances" ADD CONSTRAINT "item_issuances_qty_check" CHECK ("qty" >= 0);

