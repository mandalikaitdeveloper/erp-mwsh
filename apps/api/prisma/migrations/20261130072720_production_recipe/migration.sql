-- CreateTable
CREATE TABLE "production_recipes" (
    "item_id" TEXT NOT NULL,
    "item_type" "ItemType" NOT NULL,
    "description" VARCHAR(500),
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "production_recipes_pkey" PRIMARY KEY ("item_id")
);

-- CreateTable
CREATE TABLE "production_recipe_lines" (
    "id" SERIAL NOT NULL,
    "recipe_item_id" TEXT NOT NULL,
    "component_item_id" TEXT NOT NULL,
    "quantity" DECIMAL(18,6) NOT NULL,
    "use_size_calc" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "production_recipe_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "production_recipes_updated_at_idx" ON "production_recipes"("updated_at");

-- CreateIndex
CREATE INDEX "production_recipe_lines_recipe_item_id_id_idx" ON "production_recipe_lines"("recipe_item_id", "id");

-- CreateIndex
CREATE INDEX "production_recipe_lines_component_item_id_idx" ON "production_recipe_lines"("component_item_id");

-- AddForeignKey
ALTER TABLE "production_recipes" ADD CONSTRAINT "production_recipes_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "production_recipe_lines" ADD CONSTRAINT "production_recipe_lines_recipe_item_id_fkey" FOREIGN KEY ("recipe_item_id") REFERENCES "production_recipes"("item_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_recipe_lines" ADD CONSTRAINT "production_recipe_lines_component_item_id_fkey" FOREIGN KEY ("component_item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written SQL (D13): invariants that schema.prisma cannot show (docs/modules/production/recipe/data.md, BR1, BR3, BR6, BR34).
-- The three CHECKs sit on new tables only: no old row breaks them (L223).
ALTER TABLE "production_recipes" ADD CONSTRAINT "production_recipes_fg_only_check" CHECK ("item_type" = 'FG');

ALTER TABLE "production_recipe_lines" ADD CONSTRAINT "production_recipe_lines_quantity_check" CHECK ("quantity" >= 0.000001 AND "quantity" < 1000000000000 AND round("quantity", 6) = "quantity");

ALTER TABLE "production_recipe_lines" ADD CONSTRAINT "production_recipe_lines_not_self_check" CHECK ("component_item_id" <> "recipe_item_id");

-- Hand-written SQL: a role that holds a forecast recipe key also gets the matching production recipe key (BR12, AC15).
-- Only read and write map. Idempotent: a role that already holds the new key is skipped. No row is deleted.

UPDATE "roles" SET "permissions" = array_append("permissions", 'production:recipe:read')
WHERE 'forecast:recipe:read' = ANY("permissions") AND NOT 'production:recipe:read' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'production:recipe:write')
WHERE 'forecast:recipe:write' = ANY("permissions") AND NOT 'production:recipe:write' = ANY("permissions");

