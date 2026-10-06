import { queryOptions } from "@tanstack/react-query";
import * as recipeService from "./recipe.service";
import type { QueryFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

export const recipeQueries = {
    list: (params: QueryFGRecipeDTO) =>
        queryOptions({
            queryKey: ["forecast.recipes", params],
            queryFn: () => recipeService.list(params),
            staleTime: 0,
            refetchOnWindowFocus: true,
        }),
    detail: (fgSlug: string) =>
        queryOptions({
            queryKey: ["forecast.recipes", fgSlug],
            queryFn: () => recipeService.detail(fgSlug),
        }),
    materials: (params: QueryFGRecipeDTO) => {
        const queryKey: readonly [string, QueryFGRecipeDTO] = ["forecast.recipe.materials", params];
        return queryOptions({
            queryKey,
            queryFn: () => recipeService.materials(params),
        });
    },
};
