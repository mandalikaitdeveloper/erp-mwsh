-- CreateTable
CREATE TABLE "production_recipe_import_groups" (
    "import_id" UUID NOT NULL,
    "fg_item_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "production_recipe_import_groups_pkey" PRIMARY KEY ("import_id","fg_item_id")
);

-- CreateIndex
CREATE INDEX "production_recipe_import_groups_created_at_idx" ON "production_recipe_import_groups"("created_at");

-- AddForeignKey
ALTER TABLE "production_recipe_import_groups" ADD CONSTRAINT "production_recipe_import_groups_fg_item_id_fkey" FOREIGN KEY ("fg_item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
