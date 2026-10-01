/** Route-local search state adapter for the two recipe tabs; API DTOs remain in @erp/shared. */
import { z } from "zod";
import { QueryFGRecipeSchema, type QueryFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

const fields = QueryFGRecipeSchema.shape;
const pageFields = z.object({
  tab: z.enum(["recipes", "missing"]).catch("recipes").default("recipes"),
  recipes_search: fields.search, recipes_page: fields.page, recipes_take: fields.take,
  recipes_sortBy: fields.sortBy, recipes_sortOrder: fields.sortOrder,
  missing_search: fields.search, missing_page: fields.page, missing_take: fields.take,
  missing_sortBy: fields.sortBy, missing_sortOrder: fields.sortOrder,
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

export const recipeTableQuery = (search: RecipePageSearch, scope: RecipeTableScope): QueryFGRecipeDTO =>
  QueryFGRecipeSchema.parse(scope === "recipes" ? {
    recipe_state: "with_recipe", search: search.recipes_search, page: search.recipes_page,
    take: search.recipes_take, sortBy: search.recipes_sortBy, sortOrder: search.recipes_sortOrder,
  } : {
    recipe_state: "without_recipe", search: search.missing_search, page: search.missing_page,
    take: search.missing_take, sortBy: search.missing_sortBy, sortOrder: search.missing_sortOrder,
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
  } else {
    if (Object.hasOwn(patch, "search")) next.missing_search = patch.search;
    if (Object.hasOwn(patch, "page")) next.missing_page = patch.page;
    if (Object.hasOwn(patch, "take")) next.missing_take = patch.take;
    if (Object.hasOwn(patch, "sortBy")) next.missing_sortBy = patch.sortBy;
    if (Object.hasOwn(patch, "sortOrder")) next.missing_sortOrder = patch.sortOrder;
  }
  return RecipePageSearchSchema.parse(next);
};
