/*
  Warnings:

  - The primary key for the `finish_good_categories` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The `id` column on the `finish_good_categories` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `category_id` column on the `finish_goods` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `unit_id` column on the `finish_goods` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The primary key for the `raw_mat_categories` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The `id` column on the `raw_mat_categories` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `unit_id` column on the `raw_materials` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `raw_mat_categories_id` column on the `raw_materials` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The primary key for the `units` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The `id` column on the `units` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- DropForeignKey
ALTER TABLE "finish_goods" DROP CONSTRAINT "finish_goods_category_id_fkey";

-- DropForeignKey
ALTER TABLE "finish_goods" DROP CONSTRAINT "finish_goods_unit_id_fkey";

-- DropForeignKey
ALTER TABLE "raw_materials" DROP CONSTRAINT "raw_materials_raw_mat_categories_id_fkey";

-- DropForeignKey
ALTER TABLE "raw_materials" DROP CONSTRAINT "raw_materials_unit_id_fkey";

-- DropIndex
DROP INDEX "raw_materials_barcode_trgm";

-- DropIndex
DROP INDEX "raw_materials_name_trgm";

-- AlterTable
ALTER TABLE "finish_good_categories" DROP CONSTRAINT "finish_good_categories_pkey",
DROP COLUMN "id",
ADD COLUMN     "id" SERIAL NOT NULL,
ADD CONSTRAINT "finish_good_categories_pkey" PRIMARY KEY ("id");

-- AlterTable
ALTER TABLE "finish_goods" DROP COLUMN "category_id",
ADD COLUMN     "category_id" INTEGER,
DROP COLUMN "unit_id",
ADD COLUMN     "unit_id" INTEGER;

-- AlterTable
ALTER TABLE "raw_mat_categories" DROP CONSTRAINT "raw_mat_categories_pkey",
DROP COLUMN "id",
ADD COLUMN     "id" SERIAL NOT NULL,
ADD CONSTRAINT "raw_mat_categories_pkey" PRIMARY KEY ("id");

-- AlterTable
ALTER TABLE "raw_materials" DROP COLUMN "unit_id",
ADD COLUMN     "unit_id" INTEGER,
DROP COLUMN "raw_mat_categories_id",
ADD COLUMN     "raw_mat_categories_id" INTEGER;

-- AlterTable
ALTER TABLE "units" DROP CONSTRAINT "units_pkey",
DROP COLUMN "id",
ADD COLUMN     "id" SERIAL NOT NULL,
ADD CONSTRAINT "units_pkey" PRIMARY KEY ("id");

-- CreateIndex
CREATE INDEX "finish_goods_category_id_idx" ON "finish_goods"("category_id");

-- CreateIndex
CREATE INDEX "finish_goods_unit_id_idx" ON "finish_goods"("unit_id");

-- CreateIndex
CREATE INDEX "raw_materials_unit_id_idx" ON "raw_materials"("unit_id");

-- CreateIndex
CREATE INDEX "raw_materials_raw_mat_categories_id_idx" ON "raw_materials"("raw_mat_categories_id");

-- AddForeignKey
ALTER TABLE "finish_goods" ADD CONSTRAINT "finish_goods_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "finish_good_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finish_goods" ADD CONSTRAINT "finish_goods_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raw_materials" ADD CONSTRAINT "raw_materials_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raw_materials" ADD CONSTRAINT "raw_materials_raw_mat_categories_id_fkey" FOREIGN KEY ("raw_mat_categories_id") REFERENCES "raw_mat_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
