import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import { rateLimiter } from "../../../../middleware/rate.limit.js";
import type { RequestUser } from "../../../../types/index.js";
import { QuerySalesAnalyticsSchema, QuerySalesAnalyticsSummarySchema, RequestSalesAnalyticsReportSchema } from "./sales-analytics.schema.js";
import { channelsHandler, listHandler, reportCsvHandler, reportPrintHandler, summaryHandler } from "./sales-analytics.controller.js";

const salesAnalyticsRoute = new Hono<{ Variables: { user: RequestUser } }>();

// S15: reports are abuse-prone; 30 per account per minute, as the Discontinue material report.
const limitReports = rateLimiter({ namespace: "forecast-sales-analytics-report", maxRequests: 30, interval: 60, temporaryBlockDuration: 0, enableBlocking: false });
const reportBodyLimit = bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } });

// BR13: forecast:read on every endpoint. Validation errors keep the default status 422 (api.md).
salesAnalyticsRoute.post("/report/csv", requirePerm("forecast:read"), limitReports, reportBodyLimit, validate("json", RequestSalesAnalyticsReportSchema), reportCsvHandler);
salesAnalyticsRoute.post("/report/print", requirePerm("forecast:read"), limitReports, reportBodyLimit, validate("json", RequestSalesAnalyticsReportSchema), reportPrintHandler);
salesAnalyticsRoute.get("/summary", requirePerm("forecast:read"), validate("query", QuerySalesAnalyticsSummarySchema), summaryHandler);
salesAnalyticsRoute.get("/channels", requirePerm("forecast:read"), channelsHandler);
salesAnalyticsRoute.get("/", requirePerm("forecast:read"), validate("query", QuerySalesAnalyticsSchema), listHandler);

export default salesAnalyticsRoute;
