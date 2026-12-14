import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { QueryPurchaseOrderItemOptionsDTO } from "./item-options.schema.js";
import * as itemOptionsService from "./item-options.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const listItemOptionsHandler = async (c: PurchaseContext) => {
    const query = getValidated<QueryPurchaseOrderItemOptionsDTO>(c, "query");
    return sendSuccess(c, await itemOptionsService.listItemOptions(query, c.get("user")), 200);
};
