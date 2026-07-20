import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import * as stockService from "./stock.service.js";
import type {
    QueryFGStockDTO,
    QueryFGStockSummaryDTO,
    RequestAdjustFGStockDTO,
} from "./stock.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryFGStockDTO>(c, "query");
    const data = await stockService.list(query);
    return sendSuccess(c, data, 200);
};

export const summaryHandler = async (c: Context) => {
    const query = getValidated<QueryFGStockSummaryDTO>(c, "query");
    const data = await stockService.summary(query);
    return sendSuccess(c, data, 200);
};

export const adjustHandler = async (c: Context) => {
    const body = getValidated<RequestAdjustFGStockDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await stockService.adjust(body, actorEmail);
    await logActivity(c, "CREATE",
        `Stock FG ${data.fg_code} @${data.location_code} bulan ${data.period_month}: ${body.mode} ${body.qty} (${body.reason})`);
    return sendSuccess(c, data, 201);
};
