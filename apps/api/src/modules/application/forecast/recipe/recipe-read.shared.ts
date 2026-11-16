import { Prisma } from "@prisma/client";
import type { QueryFGRecipeDTO, ResponseFGRecipeDTO } from "./recipe.schema.js";

/*
 * Recipe reads on the item master (IM2, IM3, IM14). An FG is an item with an active FG role row
 * (finish_good_details.removed_at IS NULL) outside Trash; a component is an item with an active RM
 * role row. The wire names fg_code and rm_barcode stay (plan T11 keeps the forecast wire names); their
 * value is the item SKU (IM1b).
 */

export const FG_RECIPE_INCLUDE = {
  unit: true,
  fg_detail: {
    include: {
      recipe: {
        include: {
          items: { orderBy: { id: "asc" }, include: { rm: { include: { item: { include: { unit: true } } } } } },
        },
      },
    },
  },
} satisfies Prisma.ItemInclude;

export type FGWithRecipe = Prisma.ItemGetPayload<{ include: typeof FG_RECIPE_INCLUDE }>;

export const mapRecipeResponse = (fg: FGWithRecipe): ResponseFGRecipeDTO => {
  const recipe = fg.fg_detail?.recipe ?? null;
  return {
    fg_slug: fg.slug,
    fg_code: fg.sku,
    fg_name: fg.name,
    fg_unit: fg.unit?.name ?? null,
    description: recipe?.description ?? null,
    items: (recipe?.items ?? []).map((item) => ({
      rm_slug: item.rm.item.slug,
      rm_name: item.rm.item.name,
      rm_barcode: item.rm.item.sku,
      rm_unit: item.rm.item.unit?.name ?? null,
      quantity: Number(item.quantity),
      use_size_calc: item.use_size_calc,
    })),
    item_count: recipe?.items.length ?? 0,
    updated_by: recipe?.updated_by ?? null,
    updated_at: recipe?.updated_at ?? fg.updated_at,
  };
};

/** True while the component can still be bought and planned: not in Trash and its RM role is active. */
export const isValidRecipeComponent = (rm: { removed_at: Date | null; item: { deleted_at: Date | null } }): boolean =>
  rm.removed_at === null && rm.item.deleted_at === null;

/** FROM clause of every recipe list, count, and report query: FG items with an active FG role and their optional recipe header. */
export const RECIPE_FROM_SQL = Prisma.sql`FROM "items" fg
    JOIN "finish_good_details" fd ON fd.item_id = fg.id
    LEFT JOIN "fg_recipes" fr ON fr.fg_id = fg.id`;

export const recipeWhereSql = (query: QueryFGRecipeDTO): Prisma.Sql => {
  const conditions: Prisma.Sql[] = [
    Prisma.sql`fg.deleted_at IS NULL`,
    Prisma.sql`fd.removed_at IS NULL`,
    Prisma.sql`fg.status NOT IN ('DISCONTINUE', 'NEW_LAUNCHING')`,
  ];
  if (query.search) {
    const pattern = `%${query.search}%`;
    // FG SKU/name plus the recipe's RM name/SKU, so a material lookup lands on its BOM rows.
    conditions.push(Prisma.sql`(fg.name ILIKE ${pattern} OR fg.sku ILIKE ${pattern} OR EXISTS (
      SELECT 1 FROM "fg_recipe_items" sri
      JOIN "items" srm ON srm.id = sri.rm_id
      WHERE sri.fg_id = fg.id AND (srm.name ILIKE ${pattern} OR srm.sku ILIKE ${pattern})
    ))`);
  }
  if (query.category_slug) {
    conditions.push(Prisma.sql`fg.category_id IN (SELECT id FROM "item_categories" WHERE slug = ${query.category_slug})`);
  }
  if (query.size !== undefined) {
    conditions.push(Prisma.sql`fd.size_id IN (SELECT id FROM "finish_good_sizes" WHERE size = ${query.size})`);
  }
  const hasItems = Prisma.sql`EXISTS (SELECT 1 FROM "fg_recipe_items" ri WHERE ri.fg_id = fg.id)`;
  if (query.recipe_state === "with_recipe") conditions.push(hasItems);
  if (query.recipe_state === "without_recipe") conditions.push(Prisma.sql`NOT ${hasItems}`);
  return Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;
};

export const recipeOrderSql = (query: QueryFGRecipeDTO): Prisma.Sql => {
  const column = query.sortBy === "fg_code" ? Prisma.sql`fg.sku`
    : query.sortBy === "fg_name" ? Prisma.sql`fg.name`
    : Prisma.sql`COALESCE(fr.updated_at, fg.updated_at)`;
  const direction = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  return Prisma.sql`${column} ${direction}, fg.id ASC`;
};
