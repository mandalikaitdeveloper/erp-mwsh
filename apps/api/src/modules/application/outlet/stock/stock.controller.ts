import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { ParamOutletStockDTO, QueryOutletStockDTO, QueryOutletStockDetailDTO } from "./stock.schema.js";
import * as stockService from "./stock.service.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryOutletStockDTO>(c, "query");
    return sendSuccess(c, await stockService.list(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamOutletStockDTO>(c, "param");
    const query = getValidated<QueryOutletStockDetailDTO>(c, "query");
    return sendSuccess(c, await stockService.detail(slug, query), 200);
};
