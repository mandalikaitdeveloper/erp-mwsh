import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { resolveWarehouseScope } from "../warehouse.shared.js";
import type { ParamWarehouseStockDTO, QueryWarehouseStockDTO } from "./stock.schema.js";
import * as stockService from "./stock.service.js";

export const readHandler = async (c: Context) => {
    const { slug } = getValidated<ParamWarehouseStockDTO>(c, "param");
    const query = getValidated<QueryWarehouseStockDTO>(c, "query");
    const scope = resolveWarehouseScope(c.get("user") as RequestUser);
    const data = await stockService.read(slug, query, scope);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};
