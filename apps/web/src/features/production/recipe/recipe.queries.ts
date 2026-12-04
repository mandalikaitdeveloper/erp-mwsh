import { infiniteQueryOptions, queryOptions, skipToken } from "@tanstack/react-query";
import { nextListPage } from "@erp/shared/lib/boundary";
import type {
    QueryProductionRecipeComponentDTO,
    QueryProductionRecipeDTO,
    QueryProductionRecipeLookupDTO,
} from "@erp/shared/production/recipe/recipe.schema";
import * as recipeService from "./recipe.service";

export const PRODUCTION_RECIPE_KEY = "production.recipe";
// BR13: the infinite list loads 50 rows per batch; the API stays offset-based (ui.md, List loading mode).
export const RECIPE_PAGE_SIZE = 50;

export const productionRecipeQueries = {
    // The page number is the page param, so it never enters the key (BR13).
    infiniteList: (params: Omit<QueryProductionRecipeDTO, "page" | "take">) =>
        infiniteQueryOptions({
            queryKey: [PRODUCTION_RECIPE_KEY, "list", params],
            initialPageParam: 1,
            queryFn: ({ pageParam }) => recipeService.list({ ...params, page: pageParam, take: RECIPE_PAGE_SIZE }),
            getNextPageParam: (lastPage) => nextListPage(lastPage),
            staleTime: 30_000,
        }),
    detail: (itemId: string | null) =>
        queryOptions({
            queryKey: [PRODUCTION_RECIPE_KEY, "detail", itemId],
            queryFn: itemId === null ? skipToken : () => recipeService.detail(itemId),
        }),
    lookupComponents: (params: QueryProductionRecipeLookupDTO) =>
        queryOptions({
            queryKey: [PRODUCTION_RECIPE_KEY, "lookup", params],
            queryFn: () => recipeService.lookupComponents(params),
        }),
    componentDetail: (itemId: string | null, params: QueryProductionRecipeComponentDTO) =>
        queryOptions({
            queryKey: [PRODUCTION_RECIPE_KEY, "component", itemId, params],
            queryFn: itemId === null ? skipToken : () => recipeService.componentDetail(itemId, params),
        }),
};
