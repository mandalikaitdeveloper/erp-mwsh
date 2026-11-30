import type { ItemType } from "@prisma/client";
import type { Context } from "hono";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { QueryItemStockDTO, QueryItemStockSummaryDTO } from "./stock.schema.js";
import * as stockService from "./stock.service.js";
import type { AdjustBody } from "./stock-write.shared.js";

// One handler set per item type: each type has its own routes and keys (api.md). Reads answer no-store.
export const createStockHandlers = (itemType: ItemType) => ({
    adjust: async (c: Context) => {
        const body = getValidated<AdjustBody>(c, "json");
        const user = c.get("user") as RequestUser;
        const { data, item_sku } = await stockService.adjust(itemType, body, { id: user.id, email: user.email });
        // An identical retry returns the first result without a second activity log (AC24, BR23).
        if (data.replayed) return sendSuccess(c, data, 200);
        await logActivity(c, "CREATE",
            `Stok item ${itemType} ${item_sku} @${data.movement.location_slug} bulan ${data.movement.period_month}: ${body.mode} ${body.qty} (${body.reason})`);
        return sendSuccess(c, data, 201);
    },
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
