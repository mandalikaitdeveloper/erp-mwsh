import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import * as fgService from "./fg.service.js";
import type { QueryIntegrationCatalogDTO } from "./fg.schema.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryIntegrationCatalogDTO>(c, "query");
    return sendSuccess(c, await fgService.list(query), 200);
};
