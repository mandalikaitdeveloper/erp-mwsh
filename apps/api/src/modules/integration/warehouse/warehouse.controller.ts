import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import * as warehouseService from "./warehouse.service.js";
import type { ParamIntegrationWarehouseDTO, QueryIntegrationWarehousePageDTO } from "./warehouse.schema.js";

export const pageHandler = async (c: Context) => {
    const query = getValidated<QueryIntegrationWarehousePageDTO>(c, "query");
    return sendSuccess(c, await warehouseService.page(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamIntegrationWarehouseDTO>(c, "param");
    return sendSuccess(c, await warehouseService.detail(slug), 200);
};
