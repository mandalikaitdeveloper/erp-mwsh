-- CreateEnum
CREATE TYPE "ItemType" AS ENUM ('FG', 'RM');

-- CreateEnum
CREATE TYPE "ItemStatus" AS ENUM ('ACTIVE', 'NEW_LAUNCHING', 'DISCONTINUE');

-- CreateTable
CREATE TABLE "items" (
    "id" TEXT NOT NULL,
    "sku" VARCHAR(100) NOT NULL,
    "type" "ItemType" NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "category_id" INTEGER NOT NULL,
    "unit_id" INTEGER NOT NULL,
    "status" "ItemStatus" NOT NULL DEFAULT 'ACTIVE',
    "description" TEXT,
    "size_id" INTEGER,
    "gender" "GENDER",
    "min_stock" DECIMAL(18,2),
    "is_others" BOOLEAN,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_categories" (
    "id" SERIAL NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "name" VARCHAR(100) NOT NULL,

    CONSTRAINT "item_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "items_archive" (
    "id" TEXT NOT NULL,
    "sku" VARCHAR(100) NOT NULL,
    "type" "ItemType" NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "category_id" INTEGER NOT NULL,
    "unit_id" INTEGER NOT NULL,
    "status" "ItemStatus" NOT NULL,
    "description" TEXT,
    "size_id" INTEGER,
    "gender" "GENDER",
    "min_stock" DECIMAL(18,2),
    "is_others" BOOLEAN,
    "version" INTEGER NOT NULL,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "archived_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "items_archive_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "items_sku_key" ON "items"("sku");

-- CreateIndex
CREATE INDEX "items_type_deleted_at_status_updated_at_idx" ON "items"("type", "deleted_at", "status", "updated_at");

-- CreateIndex
CREATE INDEX "items_type_updated_at_live_idx" ON "items"("type", "updated_at") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE INDEX "items_name_trgm_idx" ON "items" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "items_sku_trgm_idx" ON "items" USING GIN ("sku" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "items_category_id_idx" ON "items"("category_id");

-- CreateIndex
CREATE INDEX "items_unit_id_idx" ON "items"("unit_id");

-- CreateIndex
CREATE INDEX "items_size_id_idx" ON "items"("size_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_categories_slug_key" ON "item_categories"("slug");

-- CreateIndex
CREATE INDEX "item_categories_name_idx" ON "item_categories"("name");

-- CreateIndex
CREATE INDEX "items_archive_archived_at_idx" ON "items_archive"("archived_at");

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "item_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_size_id_fkey" FOREIGN KEY ("size_id") REFERENCES "finish_good_sizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written SQL (D13): Prisma cannot express a CHECK.
-- The type decides which fields an item holds (BR6). The type never changes (BR1).
ALTER TABLE "items" ADD CONSTRAINT "items_type_fields_check" CHECK (
    ("type" = 'FG' AND "size_id" IS NOT NULL AND "gender" IS NOT NULL AND "min_stock" IS NULL AND "is_others" IS NULL)
    OR
    ("type" = 'RM' AND "gender" IS NULL AND "size_id" IS NULL AND "is_others" IS NOT NULL)
);

ALTER TABLE "items" ADD CONSTRAINT "items_min_stock_check" CHECK ("min_stock" IS NULL OR "min_stock" >= 0);

-- Hand-written SQL: a role that holds an inventory FG or RM key also gets the matching item key (BR15).
-- Idempotent: a role that already holds the new key is skipped.
UPDATE "roles" SET "permissions" = array_append("permissions", 'item:fg:read')
WHERE 'inventory:fg:read' = ANY("permissions") AND NOT 'item:fg:read' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'item:fg:write')
WHERE 'inventory:fg:write' = ANY("permissions") AND NOT 'item:fg:write' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'item:fg:delete')
WHERE 'inventory:fg:delete' = ANY("permissions") AND NOT 'item:fg:delete' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'item:rm:read')
WHERE 'inventory:rm:read' = ANY("permissions") AND NOT 'item:rm:read' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'item:rm:write')
WHERE 'inventory:rm:write' = ANY("permissions") AND NOT 'item:rm:write' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'item:rm:delete')
WHERE 'inventory:rm:delete' = ANY("permissions") AND NOT 'item:rm:delete' = ANY("permissions");
