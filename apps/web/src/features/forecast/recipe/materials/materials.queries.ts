import { recipeKeys } from "../recipe.queries";
import { queryOptions } from "@tanstack/react-query";
import type { QueryRecipeMaterialDTO } from "@erp/shared/forecast/recipe/materials/materials.schema";
import * as materialService from "./materials.service";

export const materialQueries = {
  detail: (rmSlug: string, params: QueryRecipeMaterialDTO) => queryOptions({
    queryKey: [...recipeKeys.materialBom, "material", rmSlug, params],
    queryFn: () => materialService.detail(rmSlug, params),
    refetchOnWindowFocus: true,
    staleTime: 0,
  }),
};
