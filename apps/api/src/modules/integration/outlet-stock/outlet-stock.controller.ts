import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import * as outletStockService from "./outlet-stock.service.js";
import type { ParamIntegrationOutletStockDTO, QueryIntegrationOutletStockDTO } from "./outlet-stock.schema.js";

export const getHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationOutletStockDTO>(c, "param");
    const query = getValidated<QueryIntegrationOutletStockDTO>(c, "query");
    return sendSuccess(c, await outletStockService.getCurrentStock(code, query), 200);
};
