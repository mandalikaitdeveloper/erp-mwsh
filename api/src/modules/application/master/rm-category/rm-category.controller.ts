import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { listRMCategories } from "./rm-category.service.js";
import type { QueryRMCategoryDTO } from "./rm-category.schema.js";

export const listRMCategoriesHandler = async (c: Context) => {
    const query = getValidated<QueryRMCategoryDTO>(c, "query");
    return sendSuccess(c, await listRMCategories(query), 200);
};
