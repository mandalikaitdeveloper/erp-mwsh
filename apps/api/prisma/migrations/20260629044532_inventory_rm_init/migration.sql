-- DropIndex
DROP INDEX "suppliers_country_trgm";

-- DropIndex
DROP INDEX "suppliers_name_trgm";

-- DropIndex
DROP INDEX "suppliers_phone_trgm";

-- CreateTable
CREATE TABLE "raw_mat_categories" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "raw_mat_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raw_materials" (
    "id" TEXT NOT NULL,
    "barcode" VARCHAR(50),
    "slug" VARCHAR(255) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "min_stock" DECIMAL(18,2),
    "unit_id" TEXT,
    "raw_mat_categories_id" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "raw_materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_materials" (
    "id" SERIAL NOT NULL,
    "supplier_id" INTEGER NOT NULL,
    "raw_material_id" TEXT NOT NULL,
    "unit_price" DECIMAL(18,2) NOT NULL,
    "min_buy" DECIMAL(18,2),
    "lead_time" INTEGER,
    "is_preferred" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "supplier_materials_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "raw_mat_categories_slug_key" ON "raw_mat_categories"("slug");

-- CreateIndex
CREATE INDEX "raw_mat_categories_name_idx" ON "raw_mat_categories"("name");

-- CreateIndex
CREATE INDEX "raw_mat_categories_updated_at_idx" ON "raw_mat_categories"("updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "raw_materials_barcode_key" ON "raw_materials"("barcode");

-- CreateIndex
CREATE UNIQUE INDEX "raw_materials_slug_key" ON "raw_materials"("slug");

-- CreateIndex
CREATE INDEX "raw_materials_deleted_at_idx" ON "raw_materials"("deleted_at");

-- CreateIndex
CREATE INDEX "raw_materials_unit_id_idx" ON "raw_materials"("unit_id");

-- CreateIndex
CREATE INDEX "raw_materials_raw_mat_categories_id_idx" ON "raw_materials"("raw_mat_categories_id");

-- CreateIndex
CREATE INDEX "raw_materials_updated_at_idx" ON "raw_materials"("updated_at");

-- CreateIndex
CREATE INDEX "raw_materials_created_at_idx" ON "raw_materials"("created_at");

-- CreateIndex
CREATE INDEX "raw_materials_name_idx" ON "raw_materials"("name");

-- CreateIndex
CREATE INDEX "raw_materials_deleted_at_updated_at_idx" ON "raw_materials"("deleted_at", "updated_at");

-- CreateIndex
CREATE INDEX "supplier_materials_raw_material_id_idx" ON "supplier_materials"("raw_material_id");

-- CreateIndex
CREATE INDEX "supplier_materials_supplier_id_idx" ON "supplier_materials"("supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_materials_supplier_id_raw_material_id_key" ON "supplier_materials"("supplier_id", "raw_material_id");

-- AddForeignKey
ALTER TABLE "raw_materials" ADD CONSTRAINT "raw_materials_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raw_materials" ADD CONSTRAINT "raw_materials_raw_mat_categories_id_fkey" FOREIGN KEY ("raw_mat_categories_id") REFERENCES "raw_mat_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_materials" ADD CONSTRAINT "supplier_materials_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_materials" ADD CONSTRAINT "supplier_materials_raw_material_id_fkey" FOREIGN KEY ("raw_material_id") REFERENCES "raw_materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;
