import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/forecast/recipe/recipe.service", () => ({
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 25, query: {} })),
    detail: vi.fn(async () => ({ fg_slug: "fg-a" })),
    materials: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 50, query: {} })),
}));

import { recipeQueries } from "@/features/forecast/recipe/recipe.queries";
import * as recipeService from "@/features/forecast/recipe/recipe.service";

describe("recipeQueries", () => {
    it("uses distinct cache keys for recipe presence scopes", () => {
        expect(recipeQueries.list({ recipe_state: "with_recipe", search: "A" }).queryKey)
            .not.toEqual(recipeQueries.list({ recipe_state: "without_recipe", search: "A" }).queryKey);
    });
    it("list() has a deterministic queryKey including params", () => {
        const opts = recipeQueries.list({ search: "abc" });
        expect(opts.queryKey).toEqual(["forecast.recipes", { search: "abc" }]);
    });

    it("list().queryFn delegates to recipeService.list", async () => {
        const opts = recipeQueries.list({ search: "abc" });
        await opts.queryFn?.(undefined as never);
        expect(recipeService.list).toHaveBeenCalledWith({ search: "abc" });
    });

    it("detail(slug).queryFn delegates to recipeService.detail", async () => {
        const opts = recipeQueries.detail("fg-a");
        await opts.queryFn?.(undefined as never);
        expect(recipeService.detail).toHaveBeenCalledWith("fg-a");
    });

    it("materials() uses the dedicated lookup key and delegates to recipeService", async () => {
        const params = { search: "rm", page: 1, take: 50 };
        const opts = recipeQueries.materials(params);
        expect(opts.queryKey).toEqual(["forecast.recipe.materials", params]);
        await opts.queryFn?.(undefined as never);
        expect(recipeService.materials).toHaveBeenCalledWith(params);
    });
});
