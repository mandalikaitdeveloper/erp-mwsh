import type { Context } from "hono";
import type { ParamProductionRecipeDTO, RequestSaveProductionRecipeDTO } from "@erp/shared/production/recipe/recipe.schema";
import { logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { describeRecipeDelete, describeRecipeSave } from "./recipe-log.shared.js";
import { deleteProductionRecipe, saveProductionRecipe } from "./recipe.service.js";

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
