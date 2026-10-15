import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { ParamOutletStockDTO, QueryOutletStockDTO, QueryOutletStockDetailDTO } from "./stock.schema.js";
import * as stockService from "./stock.service.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryOutletStockDTO>(c, "query");
    const data = await stockService.list(query);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamOutletStockDTO>(c, "param");
    const query = getValidated<QueryOutletStockDetailDTO>(c, "query");
    const data = await stockService.detail(slug, query);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};
