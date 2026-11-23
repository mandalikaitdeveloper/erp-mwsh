import { Prisma } from "@prisma/client";
import type { QueryFGRecipeDTO, ResponseFGRecipeDTO } from "./recipe.schema.js";

export const FG_RECIPE_INCLUDE = {
  unit: true,
  recipe: {
    include: {
      items: { orderBy: { id: "asc" }, include: { rm: { include: { unit: true } } } },
    },
  },
} satisfies Prisma.FinishGoodInclude;

export type FGWithRecipe = Prisma.FinishGoodGetPayload<{ include: typeof FG_RECIPE_INCLUDE }>;

export const mapRecipeResponse = (fg: FGWithRecipe): ResponseFGRecipeDTO => ({
  fg_slug: fg.slug,
  fg_code: fg.code,
  fg_name: fg.name,
  fg_unit: fg.unit?.name ?? null,
  description: fg.recipe?.description ?? null,
  items: (fg.recipe?.items ?? []).map((item) => ({
    rm_slug: item.rm.slug,
    rm_name: item.rm.name,
    rm_barcode: item.rm.barcode,
    rm_unit: item.rm.unit?.name ?? null,
    quantity: Number(item.quantity),
    use_size_calc: item.use_size_calc,
  })),
  item_count: fg.recipe?.items.length ?? 0,
  updated_by: fg.recipe?.updated_by ?? null,
  updated_at: fg.recipe?.updated_at ?? fg.updated_at,
  fg_status: fg.status,
});

export const recipeWhereSql = (query: QueryFGRecipeDTO): Prisma.Sql => {
  const conditions: Prisma.Sql[] = [
    Prisma.sql`fg.deleted_at IS NULL`,
    // BR1: every live status except NEW_LAUNCHING, which Prodev owns.
    Prisma.sql`fg.status <> 'NEW_LAUNCHING'`,
  ];
  if (query.fg_status) conditions.push(Prisma.sql`fg.status = ${query.fg_status}::"FGStatus"`);
  if (query.search) {
    const pattern = `%${query.search}%`;
    // FG code/name plus the recipe's RM name/barcode, so a material lookup lands on its BOM rows.
    conditions.push(Prisma.sql`(fg.name ILIKE ${pattern} OR fg.code ILIKE ${pattern} OR EXISTS (
      SELECT 1 FROM "fg_recipe_items" sri
      JOIN "raw_materials" srm ON srm.id = sri.rm_id
      WHERE sri.fg_id = fg.id AND (srm.name ILIKE ${pattern} OR srm.barcode ILIKE ${pattern})
    ))`);
  }
  if (query.category_slug) {
    conditions.push(Prisma.sql`fg.category_id IN (SELECT id FROM "finish_good_categories" WHERE slug = ${query.category_slug})`);
  }
  if (query.size !== undefined) {
    conditions.push(Prisma.sql`fg.size_id IN (SELECT id FROM "finish_good_sizes" WHERE size = ${query.size})`);
  }
  const hasItems = Prisma.sql`EXISTS (SELECT 1 FROM "fg_recipe_items" ri WHERE ri.fg_id = fg.id)`;
  if (query.recipe_state === "with_recipe") conditions.push(hasItems);
  if (query.recipe_state === "without_recipe") conditions.push(Prisma.sql`NOT ${hasItems}`);
  return Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;
};

export const recipeOrderSql = (query: QueryFGRecipeDTO): Prisma.Sql => {
  const column = query.sortBy === "fg_code" ? Prisma.sql`fg.code`
    : query.sortBy === "fg_name" ? Prisma.sql`fg.name`
    : Prisma.sql`COALESCE(fr.updated_at, fg.updated_at)`;
  const direction = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  return Prisma.sql`${column} ${direction}, fg.id ASC`;
};
