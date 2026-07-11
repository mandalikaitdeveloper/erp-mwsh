import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { listCategories } from "./fg-category.service.js";
import type { QueryCategoryDTO } from "./fg-category.schema.js";

export const listCategoriesHandler = async (c: Context) => {
    const query = getValidated<QueryCategoryDTO>(c, "query");
    const data = await listCategories(query);
    return sendSuccess(c, data, 200);
};
