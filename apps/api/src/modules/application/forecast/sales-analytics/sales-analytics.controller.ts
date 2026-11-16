import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import * as salesAnalyticsService from "./sales-analytics.service.js";
import type { QuerySalesAnalyticsDTO, QuerySalesAnalyticsSummaryDTO } from "./sales-analytics.schema.js";

type SalesAnalyticsContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: SalesAnalyticsContext) => {
    const query = getValidated<QuerySalesAnalyticsDTO>(c, "query");
    return sendSuccess(c, await salesAnalyticsService.list(query), 200);
};

export const summaryHandler = async (c: SalesAnalyticsContext) => {
    const query = getValidated<QuerySalesAnalyticsSummaryDTO>(c, "query");
    return sendSuccess(c, await salesAnalyticsService.summary(query), 200);
};

export const channelsHandler = async (c: SalesAnalyticsContext) => {
    return sendSuccess(c, await salesAnalyticsService.channels(), 200);
};
