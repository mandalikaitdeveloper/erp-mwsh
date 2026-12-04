import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    RecipePageSearchSchema,
    countRecipeFilters,
    patchRecipeTableSearch,
    recipePeriod,
    recipeTableQuery,
} from "@/features/production/recipe/recipe-search";

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-15T08:00:00.000Z"));
});

afterEach(() => {
    vi.useRealTimers();
});

describe("production recipe URL state defaults", () => {
    it("opens the recipes tab sorted by last update, newest first, when the URL is empty", () => {
        const search = RecipePageSearchSchema.parse({});

        expect(search).toMatchObject({
            tab: "recipes",
            recipes_sortBy: "updated_at",
            recipes_sortOrder: "desc",
            missing_sortBy: "updated_at",
            missing_sortOrder: "desc",
        });
    });

    it("holds no page in the URL state (infinite list, BR13)", () => {
        const search = RecipePageSearchSchema.parse({ recipes_page: "3", missing_page: "2", page: "4", take: "100" });

        expect(search).not.toHaveProperty("recipes_page");
        expect(search).not.toHaveProperty("missing_page");
        expect(search).not.toHaveProperty("page");
        expect(search).not.toHaveProperty("take");
    });

    it("falls back to the default for an invalid URL value (BR13)", () => {
        const search = RecipePageSearchSchema.parse({
            tab: "other", recipes_status: "NEW_LAUNCHING", recipes_sortBy: "price", recipes_sortOrder: "sideways", start_month: 13,
        });

        expect(search).toMatchObject({ tab: "recipes", recipes_sortBy: "updated_at", recipes_sortOrder: "desc" });
        expect(search.recipes_status).toBeUndefined();
        expect(search.start_month).toBeUndefined();
    });

    it("reads the filters as numbers and the status as an enum (BR13)", () => {
        const search = RecipePageSearchSchema.parse({ recipes_category_id: "5", recipes_size: "30", recipes_status: "DISCONTINUE" });

        expect(search).toMatchObject({ recipes_category_id: 5, recipes_size: 30, recipes_status: "DISCONTINUE" });
    });
});

describe("production recipe table query", () => {
    it("builds the query of the recipes tab with recipe_state with_recipe and no page", () => {
        const search = RecipePageSearchSchema.parse({ recipes_search: "GOR", recipes_category_id: "5", start_month: "11", start_year: "2026", horizon: "4" });

        const query = recipeTableQuery(search, "recipes");

        expect(query).toEqual({
            start_month: 11, start_year: 2026, horizon: 4, recipe_state: "with_recipe", search: "GOR",
            sortBy: "updated_at", sortOrder: "desc", category_id: 5, size: undefined, status: undefined,
        });
        expect(query).not.toHaveProperty("page");
        expect(query).not.toHaveProperty("take");
    });

    it("builds the query of the missing tab from the missing_ keys", () => {
        const search = RecipePageSearchSchema.parse({ recipes_search: "GOR", missing_search: "KTB", missing_status: "ACTIVE" });

        expect(recipeTableQuery(search, "missing")).toMatchObject({ recipe_state: "without_recipe", search: "KTB", status: "ACTIVE" });
    });
});

describe("production recipe period and patch", () => {
    it("defaults the period to the current UTC month and a 4 month horizon", () => {
        const search = RecipePageSearchSchema.parse({});

        expect(recipePeriod(search, new Date("2026-11-15T08:00:00.000Z"))).toEqual({ start_month: 11, start_year: 2026, horizon: 4 });
    });

    it("patches one tab and leaves the other tab's keys unchanged", () => {
        const search = RecipePageSearchSchema.parse({ missing_search: "KTB" });

        const next = patchRecipeTableSearch(search, "recipes", { search: "GOR" });

        expect(next).toMatchObject({ recipes_search: "GOR", missing_search: "KTB" });
    });

    it("clears a filter when the patch sets it to undefined", () => {
        const search = RecipePageSearchSchema.parse({ recipes_status: "ACTIVE" });

        const next = patchRecipeTableSearch(search, "recipes", { status: undefined });

        expect(next.recipes_status).toBeUndefined();
    });

    it("counts only the set filters", () => {
        expect(countRecipeFilters({ category_id: 5, size: undefined, status: "ACTIVE" })).toBe(2);
        expect(countRecipeFilters({})).toBe(0);
    });
});
