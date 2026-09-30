import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as recipeService from "./recipe.service.js";
import type { RequestFGRecipeDTO, QueryFGRecipeDTO, ParamFGRecipeDTO } from "./recipe.schema.js";
import type { RequestUser } from "../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryFGRecipeDTO>(c, "query");
    return sendSuccess(c, await recipeService.list(query), 200);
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
    const data = await recipeService.upsert(fg_slug, body, actorEmail);
    await logActivity(c, "UPDATE", `Updated recipe for FG ${fg_slug}`);
    return sendSuccess(c, data, 200);
};

export const deleteHandler = async (c: Context) => {
    const { fg_slug } = getValidated<ParamFGRecipeDTO>(c, "param");
    const data = await recipeService.destroy(fg_slug);
    await logActivity(c, "DELETE", `Deleted recipe for FG ${fg_slug}`);
    return sendSuccess(c, data, 200);
};
