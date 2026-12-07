-- AlterTable
ALTER TABLE "production_recipe_lines" ADD COLUMN     "unit_id" INTEGER;

-- CreateIndex
CREATE INDEX "production_recipe_lines_unit_id_idx" ON "production_recipe_lines"("unit_id");

-- AddForeignKey
ALTER TABLE "production_recipe_lines" ADD CONSTRAINT "production_recipe_lines_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
