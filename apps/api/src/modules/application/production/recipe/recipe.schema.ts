// The contract lives in @erp/shared (H01). This file re-exports only the schemas the recipe routes use.
export {
    ParamProductionRecipeSchema,
    QueryProductionRecipeComponentSchema,
    QueryProductionRecipeLookupSchema,
    QueryProductionRecipeSchema,
    RequestProductionRecipeReportSchema,
    RequestSaveProductionRecipeSchema,
    ResponseProductionRecipeDeleteSchema,
} from "@erp/shared/production/recipe/recipe.schema";
