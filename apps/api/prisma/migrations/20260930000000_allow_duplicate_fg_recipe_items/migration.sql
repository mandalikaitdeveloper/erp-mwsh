DROP INDEX "fg_recipe_items_fg_id_rm_id_key";
CREATE INDEX "fg_recipe_items_fg_id_rm_id_idx" ON "fg_recipe_items"("fg_id", "rm_id");
