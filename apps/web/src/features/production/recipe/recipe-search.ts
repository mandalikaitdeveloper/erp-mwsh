/** URL state of the recipe list: two tabs, filters, and sort. The page is never in the URL (BR13). */
import { z } from "zod";
import { zQueryNumber } from "@erp/shared/lib/boundary";
import {
    PRODUCTION_RECIPE_SEARCH_MAX_LENGTH,
    PRODUCTION_RECIPE_SORT_KEYS,
    type QueryProductionRecipeDTO,
} from "@erp/shared/production/recipe/recipe.schema";

export type RecipeTableScope = "recipes" | "missing";
export type RecipeFilterValues = Pick<QueryProductionRecipeDTO, "category_id" | "size" | "status">;
export type RecipeTablePatch = Partial<Pick<QueryProductionRecipeDTO, "search" | "sortBy" | "sortOrder" | "category_id" | "size" | "status">>;

const searchText = z.string().trim().max(PRODUCTION_RECIPE_SEARCH_MAX_LENGTH).optional().catch(undefined);
const sortKey = z.enum(PRODUCTION_RECIPE_SORT_KEYS).catch("updated_at");
const sortOrder = z.enum(["asc", "desc"]).catch("desc");
const categoryId = zQueryNumber.pipe(z.number().int().positive()).optional().catch(undefined);
const sizeValue = zQueryNumber.pipe(z.number().int().positive()).optional().catch(undefined);
// BR5: a recipe filter offers ACTIVE and DISCONTINUE only; an invalid value falls back to "all".
const statusFilter = z.enum(["ACTIVE", "DISCONTINUE"]).optional().catch(undefined);
const monthNumber = zQueryNumber.pipe(z.number().int().min(1).max(12)).optional().catch(undefined);
const yearNumber = zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional().catch(undefined);

// An invalid value falls back to its default (BR13). Zod drops every key that the schema does not name, so no page survives.
export const RecipePageSearchSchema = z.object({
    tab: z.enum(["recipes", "missing"]).catch("recipes"),
    start_month: monthNumber,
    start_year: yearNumber,
    horizon: monthNumber,
    recipes_search: searchText,
    recipes_sortBy: sortKey,
    recipes_sortOrder: sortOrder,
    recipes_category_id: categoryId,
    recipes_size: sizeValue,
    recipes_status: statusFilter,
    missing_search: searchText,
    missing_sortBy: sortKey,
    missing_sortOrder: sortOrder,
    missing_category_id: categoryId,
    missing_size: sizeValue,
    missing_status: statusFilter,
});
export type RecipePageSearch = z.output<typeof RecipePageSearchSchema>;

export const countRecipeFilters = (values: RecipeFilterValues): number =>
    [values.category_id, values.size, values.status].filter((value) => value !== undefined && value !== null).length;

// The period of the "Sales" block: the current UTC month and a 4 month horizon when the URL has none (BR28).
export function recipePeriod(search: RecipePageSearch, now: Date) {
    return {
        start_month: search.start_month ?? now.getUTCMonth() + 1,
        start_year: search.start_year ?? now.getUTCFullYear(),
        horizon: search.horizon ?? 4,
    };
}

export function recipeFilterValues(search: RecipePageSearch, scope: RecipeTableScope): RecipeFilterValues {
    return scope === "recipes"
        ? { category_id: search.recipes_category_id, size: search.recipes_size, status: search.recipes_status }
        : { category_id: search.missing_category_id, size: search.missing_size, status: search.missing_status };
}

// The list query without `page` and `take`: the infinite list sets the page per batch (BR13).
export function recipeTableQuery(search: RecipePageSearch, scope: RecipeTableScope): QueryProductionRecipeDTO {
    const period = { start_month: search.start_month, start_year: search.start_year, horizon: search.horizon };
    if (scope === "recipes") {
        return {
            ...period,
            recipe_state: "with_recipe",
            search: search.recipes_search,
            sortBy: search.recipes_sortBy,
            sortOrder: search.recipes_sortOrder,
            category_id: search.recipes_category_id,
            size: search.recipes_size,
            status: search.recipes_status,
        };
    }
    return {
        ...period,
        recipe_state: "without_recipe",
        search: search.missing_search,
        sortBy: search.missing_sortBy,
        sortOrder: search.missing_sortOrder,
        category_id: search.missing_category_id,
        size: search.missing_size,
        status: search.missing_status,
    };
}

// Writes the patch into the keys of one tab (`recipes_<field>` or `missing_<field>`) and parses the result again.
export function patchRecipeTableSearch(current: RecipePageSearch, scope: RecipeTableScope, patch: RecipeTablePatch): RecipePageSearch {
    const next: Record<string, unknown> = { ...current };
    for (const [field, value] of Object.entries(patch)) next[`${scope}_${field}`] = value;
    return RecipePageSearchSchema.parse(next);
}
