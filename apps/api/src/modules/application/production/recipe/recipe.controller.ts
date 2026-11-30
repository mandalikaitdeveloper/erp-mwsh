import type { Context } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { ParamProductionRecipeDTO, RequestSaveProductionRecipeDTO } from "@erp/shared/production/recipe/recipe.schema";
import { logActivity } from "../../../../lib/activity-logger.js";
import { csvResponse, sendSuccess } from "../../../../lib/api.response.js";
import { getValidated, hasPerm } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { ComponentReadAccess } from "./recipe-component.shared.js";
import type { RecipeLookupQuery } from "./recipe-lookup.shared.js";
import type { PeriodQuery } from "./recipe-history.shared.js";
import type { RecipeListQuery } from "./recipe-read.shared.js";
import { describeRecipeReport, type RecipeReportRequest } from "./recipe-report.shared.js";
import { describeRecipeDelete, describeRecipeSave } from "./recipe-log.shared.js";
import {
    deleteProductionRecipe,
    getComponentRecipe,
    getProductionRecipe,
    listProductionRecipes,
    lookupRecipeComponents,
    reportProductionRecipe,
    reportProductionRecipeCsv,
    saveProductionRecipe,
} from "./recipe.service.js";

// Every write answers through sendSuccess and writes one activity row after the commit (BR24).

export async function saveRecipeHandler(c: Context): Promise<Response> {
    const user = c.get("user") as RequestUser;
    const { item_id } = getValidated<ParamProductionRecipeDTO>(c, "param");
    const body = getValidated<RequestSaveProductionRecipeDTO>(c, "json");
    const saved = await saveProductionRecipe(item_id, body, user.email);
    await logActivity(c, saved.action, describeRecipeSave(saved.sku, saved.lineCount, saved.action === "CREATE"));
    return sendSuccess(c, saved.detail);
}

export async function deleteRecipeHandler(c: Context): Promise<Response> {
    const user = c.get("user") as RequestUser;
    const { item_id } = getValidated<ParamProductionRecipeDTO>(c, "param");
    const deleted = await deleteProductionRecipe(item_id, user.email);
    await logActivity(c, "DELETE", describeRecipeDelete(deleted.sku, deleted.lineCount));
    return sendSuccess(c, { message: "Resep berhasil dihapus" });
}

// Reads answer through sendSuccess; they write no activity row (BR24 covers the writes and the reports).

export async function listRecipesHandler(c: Context): Promise<Response> {
    const query = getValidated<RecipeListQuery>(c, "query");
    return sendSuccess(c, await listProductionRecipes(query));
}

export async function getRecipeHandler(c: Context): Promise<Response> {
    const { item_id } = getValidated<ParamProductionRecipeDTO>(c, "param");
    return sendSuccess(c, await getProductionRecipe(item_id));
}

export async function componentRecipeHandler(c: Context): Promise<Response> {
    const { item_id } = getValidated<ParamProductionRecipeDTO>(c, "param");
    const query = getValidated<PeriodQuery>(c, "query");
    return sendSuccess(c, await getComponentRecipe(item_id, query, componentReadAccess(c)));
}

// BR6: the component combobox of the recipe sheet answers the page and its total (api.md → Response bodies).
export async function lookupComponentsHandler(c: Context): Promise<Response> {
    const query = getValidated<RecipeLookupQuery>(c, "query");
    const { items, total } = await lookupRecipeComponents(query);
    return sendSuccess(c, { items, total, page: query.page, take: query.take });
}

// BR15, BR24: the report writes one activity row after the snapshot is read; the rows never enter the log.
export async function reportCsvHandler(c: Context): Promise<Response> {
    const request = getValidated<RecipeReportRequest>(c, "json");
    const csv = await reportProductionRecipeCsv(request);
    await logActivity(c, "CREATE", describeRecipeReport("csv", request));
    return csvResponse(csv, "production-recipe-report.csv");
}

export async function reportPrintHandler(c: Context): Promise<Response> {
    const request = getValidated<RecipeReportRequest>(c, "json");
    const report = await reportProductionRecipe(request);
    await logActivity(c, "CREATE", describeRecipeReport("print", request));
    return sendSuccess(c, report);
}

// BR28, BR8: the commercial block follows the read keys of the actor. The service applies them per item type.
function componentReadAccess(c: Context): ComponentReadAccess {
    return {
        items: { rm: hasPerm(c, PERMISSIONS.item.rmRead), fg: hasPerm(c, PERMISSIONS.item.fgRead) },
        supplier: { general: hasPerm(c, PERMISSIONS.supplier.read), fragrance: hasPerm(c, PERMISSIONS.supplier.fragranceRead) },
    };
}
