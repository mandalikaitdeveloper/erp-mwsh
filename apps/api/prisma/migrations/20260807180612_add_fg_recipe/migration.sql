-- AlterTable
ALTER TABLE "forecast_settings" ADD COLUMN "use_size_calc_default" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "fg_recipes" (
    "fg_id" TEXT NOT NULL,
    "description" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fg_recipes_pkey" PRIMARY KEY ("fg_id")
);

-- CreateTable
CREATE TABLE "fg_recipe_items" (
    "id" SERIAL NOT NULL,
    "fg_id" TEXT NOT NULL,
    "rm_id" TEXT NOT NULL,
    "quantity" DECIMAL(18,6) NOT NULL,
    "use_size_calc" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fg_recipe_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fg_recipes_updated_at_idx" ON "fg_recipes"("updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "fg_recipe_items_fg_id_rm_id_key" ON "fg_recipe_items"("fg_id", "rm_id");

-- CreateIndex
CREATE INDEX "fg_recipe_items_rm_id_idx" ON "fg_recipe_items"("rm_id");

-- AddForeignKey
ALTER TABLE "fg_recipes" ADD CONSTRAINT "fg_recipes_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_goods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fg_recipe_items" ADD CONSTRAINT "fg_recipe_items_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "fg_recipes"("fg_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fg_recipe_items" ADD CONSTRAINT "fg_recipe_items_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
