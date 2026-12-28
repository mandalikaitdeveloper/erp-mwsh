import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseOrderDTO } from "../po.schema.js";
import type { QueryPurchaseOrderHistoryDTO } from "./history.schema.js";
import * as historyService from "./history.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const listHistoryHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    return sendSuccess(c, await historyService.listHistory(slug, getValidated<QueryPurchaseOrderHistoryDTO>(c, "query"), c.get("user")), 200);
};
