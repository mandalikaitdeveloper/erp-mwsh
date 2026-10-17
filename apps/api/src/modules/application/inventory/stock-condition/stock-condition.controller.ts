import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { ParamStockConditionDTO, QueryStockConditionDTO } from "./stock-condition.schema.js";
import * as stockConditionService from "./stock-condition.service.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryStockConditionDTO>(c, "query");
    return sendSuccess(c, await stockConditionService.list(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockConditionDTO>(c, "param");
    return sendSuccess(c, await stockConditionService.detail(slug), 200);
};
