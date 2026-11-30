import { skipToken } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { PRODUCTION_RECIPE_KEY, productionRecipeQueries } from "@/features/production/recipe/recipe.queries";
import { ResponseProductionRecipeListSchema } from "@erp/shared/production/recipe/recipe.schema";

const FG_ID = "11111111-1111-4111-8111-111111111111";
const RM_ID = "22222222-2222-4222-8222-222222222222";

const listPage = (page: number, total: number) => ResponseProductionRecipeListSchema.parse({ items: [], total, page, take: 50, query: {} });

describe("production recipe query keys", () => {
    it("nests every key under the feature root key", () => {
        expect(productionRecipeQueries.infiniteList({ recipe_state: "with_recipe" }).queryKey[0]).toBe(PRODUCTION_RECIPE_KEY);
        expect(productionRecipeQueries.detail(FG_ID).queryKey[0]).toBe(PRODUCTION_RECIPE_KEY);
        expect(productionRecipeQueries.lookupComponents({ search: "KTB" }).queryKey[0]).toBe(PRODUCTION_RECIPE_KEY);
        expect(productionRecipeQueries.componentDetail(RM_ID, { horizon: 4 }).queryKey[0]).toBe(PRODUCTION_RECIPE_KEY);
    });

    it("splits the list key by the filters", () => {
        const withGor = productionRecipeQueries.infiniteList({ recipe_state: "with_recipe", search: "GOR" }).queryKey;
        const withKtb = productionRecipeQueries.infiniteList({ recipe_state: "with_recipe", search: "KTB" }).queryKey;

        expect(withGor).not.toEqual(withKtb);
    });

    it("keeps the page out of the list key, so every page shares one cache entry", () => {
        const key = productionRecipeQueries.infiniteList({ recipe_state: "with_recipe" }).queryKey;

        expect(JSON.stringify(key)).not.toContain("\"page\"");
    });
});

describe("production recipe infinite list", () => {
    it("starts at page 1 and asks the next batch by page while rows remain", () => {
        const options = productionRecipeQueries.infiniteList({ recipe_state: "with_recipe" });

        expect(options.initialPageParam).toBe(1);
        expect(options.getNextPageParam(listPage(1, 120), [listPage(1, 120)], 1, [1])).toBe(2);
        expect(options.getNextPageParam(listPage(3, 120), [], 3, [1, 2, 3])).toBeUndefined();
    });

    it("keeps a list for 30 seconds before it refetches", () => {
        const options = productionRecipeQueries.infiniteList({ recipe_state: "with_recipe" });

        expect(options.staleTime).toBe(30_000);
    });
});

describe("production recipe detail and component queries", () => {
    it("gates the detail query with skipToken when no item id is set", () => {
        expect(productionRecipeQueries.detail(null).queryFn).toBe(skipToken);
    });

    it("gates the component detail query with skipToken when no component is set", () => {
        expect(productionRecipeQueries.componentDetail(null, {}).queryFn).toBe(skipToken);
    });

    it("splits the detail key by the item id", () => {
        expect(productionRecipeQueries.detail(FG_ID).queryKey).not.toEqual(productionRecipeQueries.detail(RM_ID).queryKey);
    });
});
