/*
  Warnings:

  - The primary key for the `finish_good_sizes` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The `id` column on the `finish_good_sizes` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `size_id` column on the `finish_goods` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- DropForeignKey
ALTER TABLE "finish_goods" DROP CONSTRAINT "finish_goods_size_id_fkey";

-- AlterTable
ALTER TABLE "finish_good_sizes" DROP CONSTRAINT "finish_good_sizes_pkey",
DROP COLUMN "id",
ADD COLUMN     "id" SERIAL NOT NULL,
ADD CONSTRAINT "finish_good_sizes_pkey" PRIMARY KEY ("id");

-- AlterTable
ALTER TABLE "finish_goods" DROP COLUMN "size_id",
ADD COLUMN     "size_id" INTEGER;

-- CreateIndex
CREATE INDEX "finish_goods_size_id_idx" ON "finish_goods"("size_id");

-- AddForeignKey
ALTER TABLE "finish_goods" ADD CONSTRAINT "finish_goods_size_id_fkey" FOREIGN KEY ("size_id") REFERENCES "finish_good_sizes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
