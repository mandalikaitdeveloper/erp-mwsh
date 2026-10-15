import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import * as outletService from "./outlet.service.js";
import type { QueryIntegrationCatalogDTO } from "./outlet.schema.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryIntegrationCatalogDTO>(c, "query");
    return sendSuccess(c, await outletService.list(query), 200);
};
