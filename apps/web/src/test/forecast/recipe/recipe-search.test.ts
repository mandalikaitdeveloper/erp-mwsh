import { describe, expect, it } from "vitest";
import { RecipePageSearchSchema, countRecipeFilters, recipeTableQuery, patchRecipeTableSearch, resolveRecipePeriod, recipeForecastHandoff } from "@/features/forecast/recipe/recipe-search";

describe("independent recipe table search", () => {
  it("resolves UTC anchor once and preserves an explicit period", () => {
    const now = new Date("2026-12-31T23:30:00Z");
    expect(resolveRecipePeriod(RecipePageSearchSchema.parse({}), now)).toEqual({ start_month: 12, start_year: 2026, horizon: 4 });
    expect(resolveRecipePeriod(RecipePageSearchSchema.parse({ start_month: 1, start_year: 2027, horizon: 1 }), now)).toEqual({ start_month: 1, start_year: 2027, horizon: 4 });
    expect(() => resolveRecipePeriod(RecipePageSearchSchema.parse({ start_month: 12, start_year: 2100, horizon: 12 }), now)).toThrow();
  });
  it.each([1, 4, 12])("inherits Forecast horizon %s without inheriting its historical anchor", horizon => {
    expect(recipeForecastHandoff("/forecast/others", { horizon, start_year: 2020, start_month: 1 })).toEqual({ horizon });
    expect(recipeForecastHandoff("/forecast", { horizon: String(horizon) })).toEqual({ horizon });
  });
  it("rejects invalid horizon and leaves unrelated navigation alone", () => {
    expect(recipeForecastHandoff("/forecast", { horizon: 13 })).toEqual({});
    expect(recipeForecastHandoff("/inventory/fg", { horizon: 12 })).toBeUndefined();
  });
  it("keeps the same explicit BOM period across both tabs and filter changes", () => {
    const search = RecipePageSearchSchema.parse({ start_month: "12", start_year: "2026", horizon: "2" });
    for (const scope of ["recipes", "missing"] as const) {
      expect(recipeTableQuery(search, scope)).toMatchObject({ start_month: 12, start_year: 2026, horizon: 2 });
    }
    expect(patchRecipeTableSearch(search, "recipes", { page: 2 })).toMatchObject({ start_month: 12, start_year: 2026, horizon: 2 });
  });
  it("migrates legacy URL fields before applying defaults", () => {
    const search = RecipePageSearchSchema.parse({ search: "old", page: "4", take: "50", sortBy: "fg_code", sortOrder: "asc" });
    expect(recipeTableQuery(search, "recipes")).toMatchObject({ search: "old", page: 4, take: 50, sortBy: "fg_code", recipe_state: "with_recipe" });
    expect(recipeTableQuery(search, "missing")).toMatchObject({ page: 1, take: 25, recipe_state: "without_recipe" });
  });
  it("prefers scoped values and preserves the other table when patching", () => {
    const initial = RecipePageSearchSchema.parse({ page: 4, recipes_page: 2, recipes_search: "A", missing_page: 7 });
    const next = patchRecipeTableSearch(initial, "recipes", { page: 3 });
    expect(next).toMatchObject({ recipes_page: 3, recipes_search: "A", missing_page: 7 });
    expect(next).not.toHaveProperty("page");
    expect(recipeTableQuery(initial, "recipes").page).toBe(2);
  });
  it("keeps category and size filters per tab and clears them through a patch", () => {
    const search = RecipePageSearchSchema.parse({ recipes_category_slug: "edp", recipes_size: "100", missing_size: "50" });
    expect(recipeTableQuery(search, "recipes")).toMatchObject({ category_slug: "edp", size: 100 });
    expect(recipeTableQuery(search, "missing")).toMatchObject({ size: 50 });
    expect(recipeTableQuery(search, "missing").category_slug).toBeUndefined();
    const next = patchRecipeTableSearch(search, "recipes", { category_slug: undefined, size: 30, page: 1 });
    expect(next).toMatchObject({ recipes_size: 30, recipes_page: 1, missing_size: 50 });
    expect(next.recipes_category_slug).toBeUndefined();
  });
  it("keeps the FG status filter per tab, counts it, and clears it through a patch", () => {
    const search = RecipePageSearchSchema.parse({ recipes_fg_status: "DISCONTINUE", missing_fg_status: "ACTIVE" });
    expect(recipeTableQuery(search, "recipes")).toMatchObject({ fg_status: "DISCONTINUE" });
    expect(recipeTableQuery(search, "missing")).toMatchObject({ fg_status: "ACTIVE" });
    const next = patchRecipeTableSearch(search, "recipes", { fg_status: "PENDING", page: 1 });
    expect(next).toMatchObject({ recipes_fg_status: "PENDING", missing_fg_status: "ACTIVE", recipes_page: 1 });
    const cleared = patchRecipeTableSearch(next, "missing", { fg_status: undefined });
    expect(cleared.missing_fg_status).toBeUndefined();
    expect(cleared.recipes_fg_status).toBe("PENDING");
    expect(recipeTableQuery(RecipePageSearchSchema.parse({}), "recipes").fg_status).toBeUndefined();
    expect(countRecipeFilters({ category_slug: "edp", fg_status: "FAVOURITE" })).toBe(2);
    expect(countRecipeFilters({ fg_status: "DISCONTINUE" })).toBe(1);
    expect(countRecipeFilters({})).toBe(0);
  });
  it("clears scoped search without restoring legacy fields", () => {
    const initial = RecipePageSearchSchema.parse({ search: "old", missing_search: "B" });
    const next = patchRecipeTableSearch(initial, "recipes", { search: undefined, page: 1 });
    expect(next.recipes_search).toBeUndefined();
    expect(next.missing_search).toBe("B");
  });
});
