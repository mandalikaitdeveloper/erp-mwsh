import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import * as forecastGroupService from "./forecast-group.service.js";
import type { QueryIntegrationForecastGroupPageDTO } from "./forecast-group.schema.js";

export const pageHandler = async (c: Context) => {
    const query = getValidated<QueryIntegrationForecastGroupPageDTO>(c, "query");
    return sendSuccess(c, await forecastGroupService.page(query), 200);
};
