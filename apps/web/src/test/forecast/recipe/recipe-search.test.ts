import { describe, expect, it } from "vitest";
import { RecipePageSearchSchema, recipeTableQuery, patchRecipeTableSearch } from "@/features/forecast/recipe/recipe-search.schema";

describe("independent recipe table search", () => {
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
  it("clears scoped search without restoring legacy fields", () => {
    const initial = RecipePageSearchSchema.parse({ search: "old", missing_search: "B" });
    const next = patchRecipeTableSearch(initial, "recipes", { search: undefined, page: 1 });
    expect(next.recipes_search).toBeUndefined();
    expect(next.missing_search).toBe("B");
  });
});
