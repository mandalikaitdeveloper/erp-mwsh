-- AlterTable
ALTER TABLE "items" ADD COLUMN     "unit_conversion_id" INTEGER;

-- CreateTable
CREATE TABLE "unit_conversions" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "base_unit_id" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "unit_conversions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unit_conversion_levels" (
    "id" SERIAL NOT NULL,
    "conversion_id" INTEGER NOT NULL,
    "parent_unit_id" INTEGER NOT NULL,
    "child_unit_id" INTEGER NOT NULL,
    "parent_quantity" DECIMAL(16,6) NOT NULL,
    "child_quantity" DECIMAL(16,6) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "unit_conversion_levels_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "unit_conversions_base_unit_id_idx" ON "unit_conversions"("base_unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "unit_conversions_id_base_unit_id_key" ON "unit_conversions"("id", "base_unit_id");

-- CreateIndex
CREATE INDEX "unit_conversion_levels_conversion_id_id_idx" ON "unit_conversion_levels"("conversion_id", "id");

-- CreateIndex
CREATE INDEX "unit_conversion_levels_parent_unit_id_idx" ON "unit_conversion_levels"("parent_unit_id");

-- CreateIndex
CREATE INDEX "unit_conversion_levels_child_unit_id_idx" ON "unit_conversion_levels"("child_unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "unit_conversion_levels_conversion_id_child_unit_id_key" ON "unit_conversion_levels"("conversion_id", "child_unit_id");

-- CreateIndex
CREATE INDEX "items_unit_conversion_id_idx" ON "items"("unit_conversion_id");

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_unit_conversion_id_unit_id_fkey" FOREIGN KEY ("unit_conversion_id", "unit_id") REFERENCES "unit_conversions"("id", "base_unit_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "unit_conversions" ADD CONSTRAINT "unit_conversions_base_unit_id_fkey" FOREIGN KEY ("base_unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_conversion_levels" ADD CONSTRAINT "unit_conversion_levels_conversion_id_fkey" FOREIGN KEY ("conversion_id") REFERENCES "unit_conversions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_conversion_levels" ADD CONSTRAINT "unit_conversion_levels_parent_unit_id_fkey" FOREIGN KEY ("parent_unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_conversion_levels" ADD CONSTRAINT "unit_conversion_levels_child_unit_id_fkey" FOREIGN KEY ("child_unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hand-written SQL: BR18 bounds of a level quantity; Prisma cannot express a CHECK (D13).
ALTER TABLE "unit_conversion_levels" ADD CONSTRAINT "unit_conversion_levels_quantity_check"
    CHECK ("parent_quantity" > 0 AND "parent_quantity" <= 1000000000 AND "child_quantity" > 0 AND "child_quantity" <= 1000000000);

-- Hand-written SQL: BR3 a level never links a unit to itself.
ALTER TABLE "unit_conversion_levels" ADD CONSTRAINT "unit_conversion_levels_not_self_check"
    CHECK ("parent_unit_id" <> "child_unit_id");

-- Hand-written SQL: BR1 a conversion name is unique without regard to case; Prisma cannot express an expression index.
CREATE UNIQUE INDEX "unit_conversions_name_lower_key" ON "unit_conversions" (lower("name"));
