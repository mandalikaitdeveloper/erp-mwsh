import { queryOptions } from "@tanstack/react-query";
import * as recipeService from "./recipe.service";
import type { QueryFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

export const recipeKeys = { all: ["forecast.recipes"] as const, materialBom: ["forecast.recipe.bom"] as const };

export const recipeQueries = {
    list: (params: QueryFGRecipeDTO) =>
        queryOptions({
            queryKey: [...recipeKeys.all, params],
            queryFn: () => recipeService.list(params),
            staleTime: 0,
            refetchOnWindowFocus: true,
        }),
    detail: (fgSlug: string) =>
        queryOptions({
            queryKey: [...recipeKeys.all, fgSlug],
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
