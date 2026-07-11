-- CreateEnum
CREATE TYPE "OutletType" AS ENUM ('RETAIL', 'ONLINE', 'POPUP');


-- CreateTable
CREATE TABLE "outlets" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "type" "OutletType" NOT NULL DEFAULT 'RETAIL',
    "phone" VARCHAR(20),
    "address" TEXT,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "outlets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outlet_warehouses" (
    "outlet_id" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "priority" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outlet_warehouses_pkey" PRIMARY KEY ("outlet_id","warehouse_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "outlets_slug_key" ON "outlets"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "outlets_code_key" ON "outlets"("code");

-- CreateIndex
CREATE INDEX "outlets_deleted_at_idx" ON "outlets"("deleted_at");

-- CreateIndex
CREATE INDEX "outlets_deleted_at_updated_at_idx" ON "outlets"("deleted_at", "updated_at");

-- CreateIndex
CREATE INDEX "outlets_deleted_at_name_idx" ON "outlets"("deleted_at", "name");

-- CreateIndex
CREATE INDEX "outlets_deleted_at_created_at_idx" ON "outlets"("deleted_at", "created_at");

-- CreateIndex
CREATE INDEX "outlets_updated_at_idx" ON "outlets"("updated_at");

-- CreateIndex
CREATE INDEX "outlets_created_at_idx" ON "outlets"("created_at");

-- CreateIndex
CREATE INDEX "outlets_name_idx" ON "outlets"("name");

-- CreateIndex
CREATE INDEX "outlets_type_idx" ON "outlets"("type");

-- CreateIndex
CREATE INDEX "outlet_warehouses_warehouse_id_idx" ON "outlet_warehouses"("warehouse_id");

-- AddForeignKey
ALTER TABLE "outlet_warehouses" ADD CONSTRAINT "outlet_warehouses_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outlet_warehouses" ADD CONSTRAINT "outlet_warehouses_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- GIN trigram indexes for contains-insensitive search on name + code
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "outlets_name_trgm" ON "outlets" USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "outlets_code_trgm" ON "outlets" USING GIN (code gin_trgm_ops);

