-- CreateEnum
CREATE TYPE "WarehouseType" AS ENUM ('FINISH_GOODS', 'RAW_MATERIAL');

-- CreateTable
CREATE TABLE "warehouses" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "type" "WarehouseType"[],
    "address" TEXT,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "warehouses_slug_key" ON "warehouses"("slug");

-- CreateIndex
CREATE INDEX "warehouses_deleted_at_idx" ON "warehouses"("deleted_at");

-- CreateIndex
CREATE INDEX "warehouses_deleted_at_updated_at_idx" ON "warehouses"("deleted_at", "updated_at");

-- CreateIndex
CREATE INDEX "warehouses_updated_at_idx" ON "warehouses"("updated_at");

-- CreateIndex
CREATE INDEX "warehouses_name_idx" ON "warehouses"("name");

-- CreateIndex
CREATE INDEX "warehouses_created_at_idx" ON "warehouses"("created_at");

-- CreateIndex
CREATE INDEX "warehouses_type_idx" ON "warehouses" USING GIN ("type");
