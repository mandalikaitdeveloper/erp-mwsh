import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { QuerySalesAnalyticsSchema, QuerySalesAnalyticsSummarySchema } from "./sales-analytics.schema.js";
import { channelsHandler, listHandler, summaryHandler } from "./sales-analytics.controller.js";

const salesAnalyticsRoute = new Hono<{ Variables: { user: RequestUser } }>();

// BR13: forecast:read on every endpoint. Query errors keep the default status 422 (api.md).
salesAnalyticsRoute.get("/summary", requirePerm("forecast:read"), validate("query", QuerySalesAnalyticsSummarySchema), summaryHandler);
salesAnalyticsRoute.get("/channels", requirePerm("forecast:read"), channelsHandler);
salesAnalyticsRoute.get("/", requirePerm("forecast:read"), validate("query", QuerySalesAnalyticsSchema), listHandler);

export default salesAnalyticsRoute;
