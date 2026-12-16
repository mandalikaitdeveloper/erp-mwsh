import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import * as fgService from "./fg.service.js";
import type { QueryIntegrationFGCatalogDTO, QueryIntegrationFGPageDTO } from "./fg.schema.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryIntegrationFGCatalogDTO>(c, "query");
    return sendSuccess(c, await fgService.list(query), 200);
};

export const pageHandler = async (c: Context) => {
    const query = getValidated<QueryIntegrationFGPageDTO>(c, "query");
    return sendSuccess(c, await fgService.page(query), 200);
};

export const filterOptionsHandler = async (c: Context) => sendSuccess(c, await fgService.filterOptions(), 200);
