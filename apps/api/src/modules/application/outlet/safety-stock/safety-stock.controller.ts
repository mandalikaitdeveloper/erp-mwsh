import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { QueryOutletSafetyStockDTO } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import * as safetyStockService from "./safety-stock.service.js";

export const detailHandler = async (c: Context) => {
    const query = getValidated<QueryOutletSafetyStockDTO>(c, "query");
    const data = await safetyStockService.detail(query);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const summaryHandler = async (c: Context) => {
    const query = getValidated<QueryOutletSafetyStockDTO>(c, "query");
    const data = await safetyStockService.summary(query);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};
