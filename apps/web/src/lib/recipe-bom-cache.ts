import type { QueryClient } from "@tanstack/react-query";
import { FORECAST_RECIPES_KEY, FORECAST_RECIPE_BOM_KEY, FORECAST_RM_KEY } from "./query-roots";

export const invalidateRecipeBom = async (client: QueryClient): Promise<void> => {
  await Promise.all([
    client.invalidateQueries({ queryKey: [FORECAST_RECIPES_KEY], type: "all" }),
    client.invalidateQueries({ queryKey: [FORECAST_RECIPE_BOM_KEY], type: "all" }),
    client.invalidateQueries({
      predicate: query => query.queryKey[0] === FORECAST_RM_KEY && query.queryKey[1] !== "run",
      type: "all",
    }),
  ]);
};
