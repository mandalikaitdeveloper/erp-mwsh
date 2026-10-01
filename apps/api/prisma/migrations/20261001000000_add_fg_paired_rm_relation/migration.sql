-- AlterTable
ALTER TABLE "raw_materials" ADD COLUMN     "paired_fg_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "raw_materials_paired_fg_id_key" ON "raw_materials"("paired_fg_id");

-- AddForeignKey
ALTER TABLE "raw_materials" ADD CONSTRAINT "raw_materials_paired_fg_id_fkey" FOREIGN KEY ("paired_fg_id") REFERENCES "finish_goods"("id") ON DELETE SET NULL ON UPDATE CASCADE;
