/** Route-local search state adapter for the two recipe tabs; API DTOs remain in @erp/shared. */
import { z } from "zod";
import { QueryFGRecipeSchema, QueryFGRecipeBOMSchema, type QueryFGRecipeDTO, type QueryFGRecipeBOMDTO } from "@erp/shared/forecast/recipe/recipe.schema";

const fields = QueryFGRecipeSchema.shape;
const pageFields = z.object({
  start_month: fields.start_month,
  start_year: fields.start_year,
  horizon: fields.horizon,
  tab: z.enum(["recipes", "missing"]).catch("recipes").default("recipes"),
  recipes_search: fields.search, recipes_page: fields.page, recipes_take: fields.take,
  recipes_sortBy: fields.sortBy, recipes_sortOrder: fields.sortOrder,
  recipes_category_slug: fields.category_slug, recipes_size: fields.size, recipes_fg_status: fields.fg_status,
  missing_search: fields.search, missing_page: fields.page, missing_take: fields.take,
  missing_sortBy: fields.sortBy, missing_sortOrder: fields.sortOrder,
  missing_category_slug: fields.category_slug, missing_size: fields.size, missing_fg_status: fields.fg_status,
});

export const RecipePageSearchSchema = z.preprocess((input) => {
  const parsed = z.record(z.string(), z.unknown()).safeParse(input);
  if (!parsed.success) return input;
  const value = parsed.data;
  return {
    ...value,
    recipes_search: value.recipes_search ?? value.search,
    recipes_page: value.recipes_page ?? value.page,
    recipes_take: value.recipes_take ?? value.take,
    recipes_sortBy: value.recipes_sortBy ?? value.sortBy,
    recipes_sortOrder: value.recipes_sortOrder ?? value.sortOrder,
  };
}, pageFields);

export type RecipePageSearch = z.output<typeof RecipePageSearchSchema>;
export type RecipeTableScope = "recipes" | "missing";
export type RecipeFilterValues = Pick<QueryFGRecipeDTO, "category_slug" | "size" | "fg_status">;

export const countRecipeFilters = (values: RecipeFilterValues): number =>
  [values.category_slug, values.size, values.fg_status].filter((value) => value !== undefined && value !== null).length;

export function resolveRecipePeriod(search: RecipePageSearch, now: Date): QueryFGRecipeBOMDTO {
  return QueryFGRecipeBOMSchema.parse({
    start_month: search.start_month ?? now.getUTCMonth() + 1,
    start_year: search.start_year ?? now.getUTCFullYear(),
    horizon: search.horizon ?? 4,
  });
}

export function recipePeriod(search: RecipePageSearch): QueryFGRecipeBOMDTO {
  return QueryFGRecipeBOMSchema.parse(search);
}

export function recipeForecastHandoff(pathname: string, search: unknown): { horizon?: number } | undefined {
  if (!["/forecast", "/forecast/", "/forecast/others", "/forecast/others/"].includes(pathname)) return undefined;
  const record = z.record(z.string(), z.unknown()).safeParse(search);
  const horizon = fields.horizon.safeParse(record.success ? record.data.horizon : undefined);
  return horizon.success && horizon.data !== undefined ? { horizon: horizon.data } : {};
}

export const recipeTableQuery = (search: RecipePageSearch, scope: RecipeTableScope): QueryFGRecipeDTO =>
  QueryFGRecipeSchema.parse(scope === "recipes" ? {
    start_month: search.start_month, start_year: search.start_year, horizon: search.horizon,
    recipe_state: "with_recipe", search: search.recipes_search, page: search.recipes_page,
    take: search.recipes_take, sortBy: search.recipes_sortBy, sortOrder: search.recipes_sortOrder,
    category_slug: search.recipes_category_slug, size: search.recipes_size, fg_status: search.recipes_fg_status,
  } : {
    start_month: search.start_month, start_year: search.start_year, horizon: search.horizon,
    recipe_state: "without_recipe", search: search.missing_search, page: search.missing_page,
    take: search.missing_take, sortBy: search.missing_sortBy, sortOrder: search.missing_sortOrder,
    category_slug: search.missing_category_slug, size: search.missing_size, fg_status: search.missing_fg_status,
  });

export const patchRecipeTableSearch = (
  current: RecipePageSearch, scope: RecipeTableScope, patch: Partial<QueryFGRecipeDTO>,
): RecipePageSearch => {
  const next = { ...current };
  if (scope === "recipes") {
    if (Object.hasOwn(patch, "search")) next.recipes_search = patch.search;
    if (Object.hasOwn(patch, "page")) next.recipes_page = patch.page;
    if (Object.hasOwn(patch, "take")) next.recipes_take = patch.take;
    if (Object.hasOwn(patch, "sortBy")) next.recipes_sortBy = patch.sortBy;
    if (Object.hasOwn(patch, "sortOrder")) next.recipes_sortOrder = patch.sortOrder;
    if (Object.hasOwn(patch, "category_slug")) next.recipes_category_slug = patch.category_slug;
    if (Object.hasOwn(patch, "size")) next.recipes_size = patch.size;
    if (Object.hasOwn(patch, "fg_status")) next.recipes_fg_status = patch.fg_status;
  } else {
    if (Object.hasOwn(patch, "search")) next.missing_search = patch.search;
    if (Object.hasOwn(patch, "page")) next.missing_page = patch.page;
    if (Object.hasOwn(patch, "take")) next.missing_take = patch.take;
    if (Object.hasOwn(patch, "sortBy")) next.missing_sortBy = patch.sortBy;
    if (Object.hasOwn(patch, "sortOrder")) next.missing_sortOrder = patch.sortOrder;
    if (Object.hasOwn(patch, "category_slug")) next.missing_category_slug = patch.category_slug;
    if (Object.hasOwn(patch, "size")) next.missing_size = patch.size;
    if (Object.hasOwn(patch, "fg_status")) next.missing_fg_status = patch.fg_status;
  }
  return RecipePageSearchSchema.parse(next);
};
