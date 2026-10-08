import type { RequestFGRecipeTableReportDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import type { Context } from "hono";
import { sendSuccess, csvResponse } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as recipeService from "./recipe.service.js";
import * as recipeExportService from "./recipe-export.service.js";
import type { RequestFGRecipeDTO, QueryFGRecipeDTO, ParamFGRecipeDTO, QueryFGRecipeExportDTO } from "./recipe.schema.js";
import type { RequestUser } from "../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryFGRecipeDTO>(c, "query");
    return sendSuccess(c, await recipeService.list(query), 200);
};

export const exportCsvHandler = async (c: Context) => {
    const query = getValidated<QueryFGRecipeExportDTO>(c, "query");
    const buffer = await recipeExportService.exportCsv(query);
    return new Response(new Uint8Array(buffer), {
        status: 200,
        headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="recipes-${Date.now()}.csv"`,
        },
    });
};

export const exportPrintHandler = async (c: Context) => {
    const query = getValidated<QueryFGRecipeExportDTO>(c, "query");
    return sendSuccess(c, await recipeExportService.exportRows(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { fg_slug } = getValidated<ParamFGRecipeDTO>(c, "param");
    return sendSuccess(c, await recipeService.detail(fg_slug), 200);
};

export const materialOptionsHandler = async (c: Context) => {
    const query = getValidated<QueryFGRecipeDTO>(c, "query");
    return sendSuccess(c, await recipeService.materialOptions(query), 200);
};

export const upsertHandler = async (c: Context) => {
    const { fg_slug } = getValidated<ParamFGRecipeDTO>(c, "param");
    const body        = getValidated<RequestFGRecipeDTO>(c, "json");
    const actorEmail  = (c.get("user") as RequestUser).email;
    const { recipe, activity } = await recipeService.upsertWithOutcome(fg_slug, body, actorEmail);
    await logActivity(c, activity, `${activity === "CREATE" ? "Created" : "Updated"} recipe for FG ${fg_slug}`);
    return sendSuccess(c, recipe, 200);
};

export const deleteHandler = async (c: Context) => {
    const { fg_slug } = getValidated<ParamFGRecipeDTO>(c, "param");
    const data = await recipeService.destroy(fg_slug);
    await logActivity(c, "DELETE", `Deleted recipe for FG ${fg_slug}`);
    return sendSuccess(c, data, 200);
};

export const reportPrintHandler = async (c: Context) => {
    const request = getValidated<RequestFGRecipeTableReportDTO>(c, "json");
    const data = await recipeService.reportRows(request);
    await logActivity(c, "CREATE", `Report recipe: print, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return sendSuccess(c, data, 200);
};

export const reportCsvHandler = async (c: Context) => {
    const request = getValidated<RequestFGRecipeTableReportDTO>(c, "json");
    const data = await recipeService.reportCsv(request);
    await logActivity(c, "CREATE", `Report recipe: csv, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return csvResponse(data, "recipe-report.csv");
};
