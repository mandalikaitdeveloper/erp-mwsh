import type { ItemType } from "@prisma/client";
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { QueryItemStockDTO, QueryItemStockSummaryDTO } from "./stock.schema.js";
import * as stockService from "./stock.service.js";

// One handler set per item type: each type has its own routes and keys (api.md). Reads answer no-store.
export const createStockHandlers = (itemType: ItemType) => ({
    list: async (c: Context) => {
        const query = getValidated<QueryItemStockDTO>(c, "query");
        const data = await stockService.list(itemType, query);
        c.header("Cache-Control", "no-store");
        return sendSuccess(c, data, 200);
    },
    summary: async (c: Context) => {
        const query = getValidated<QueryItemStockSummaryDTO>(c, "query");
        const data = await stockService.summary(itemType, query);
        c.header("Cache-Control", "no-store");
        return sendSuccess(c, data, 200);
    },
    locations: async (c: Context) => {
        const data = await stockService.locations();
        c.header("Cache-Control", "no-store");
        return sendSuccess(c, data, 200);
    },
});
