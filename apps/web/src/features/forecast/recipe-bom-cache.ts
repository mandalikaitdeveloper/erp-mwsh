import type { QueryClient } from "@tanstack/react-query";
import { FORECAST_RM_KEY } from "./rm/rm.queries";

// Roots that no query defines today. A cache refresh still names them, so the value stays one constant.
export const FORECAST_RECIPES_KEY = "forecast.recipes";
export const FORECAST_RECIPE_BOM_KEY = "forecast.recipe.bom";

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
