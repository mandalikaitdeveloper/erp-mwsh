import type { Context } from "hono";
import { csvResponse, sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import * as salesAnalyticsService from "./sales-analytics.service.js";
import * as salesAnalyticsReportService from "./sales-analytics.report.service.js";
import type { SalesAnalyticsReportRequest } from "./sales-analytics.report.service.js";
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

// S02, S18: one activity log row per report, written after the service succeeds. Metadata only, never row data.
const reportLog = (kind: "csv" | "print", request: SalesAnalyticsReportRequest): string =>
    `Report Sales Analytics: ${kind}, tab=${request.query?.tab ?? "all"}, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`;

export const reportCsvHandler = async (c: SalesAnalyticsContext) => {
    const request = getValidated<SalesAnalyticsReportRequest>(c, "json");
    const data = await salesAnalyticsReportService.reportCsv(request);
    await logActivity(c, "CREATE", reportLog("csv", request));
    return csvResponse(data, "sales-analytics-report.csv");
};

export const reportPrintHandler = async (c: SalesAnalyticsContext) => {
    const request = getValidated<SalesAnalyticsReportRequest>(c, "json");
    const data = await salesAnalyticsReportService.reportRows(request);
    await logActivity(c, "CREATE", reportLog("print", request));
    return sendSuccess(c, data, 200);
};
