import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import * as categoryService from "./category.service.js";
import type { QueryItemCategoryDTO } from "./category.schema.js";

export const listItemCategoriesHandler = async (c: Context) => {
    const query = getValidated<QueryItemCategoryDTO>(c, "query");
    return sendSuccess(c, await categoryService.listItemCategories(query), 200);
};
