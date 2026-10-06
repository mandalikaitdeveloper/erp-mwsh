import { skipToken, useQuery } from "@tanstack/react-query";
import type { QueryRecipeMaterialDTO } from "@erp/shared/forecast/recipe/materials/materials.schema";
import { materialQueries } from "./materials.queries";

export function useRecipeMaterial(rmSlug: string, params: QueryRecipeMaterialDTO) {
  const options = materialQueries.detail(rmSlug, params);
  return useQuery({ ...options, queryFn: rmSlug ? options.queryFn : skipToken });
}
