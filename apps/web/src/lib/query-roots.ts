// Root keys that a cache helper in `src/lib/` addresses. `lib/` never imports a feature, so the roots live
// here and the feature query factories import them (FA06). Each value equals the key of the factory it names.
export const INVENTORY_RM_KEY = "inventory.rm";
export const RM_ISSUANCE_QUERY_ROOT = ["inventory", "issuance", "rm"] as const;
export const FORECAST_RM_KEY = "forecast-rm";
// Roots that no query defines today. A cache refresh still names them, so the value stays one constant.
export const FORECAST_RECIPES_KEY = "forecast.recipes";
export const FORECAST_RECIPE_BOM_KEY = "forecast.recipe.bom";
