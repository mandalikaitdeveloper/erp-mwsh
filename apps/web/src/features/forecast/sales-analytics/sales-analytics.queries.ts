import { queryOptions, skipToken } from "@tanstack/react-query";
import type { QuerySalesAnalyticsInput } from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import * as salesAnalyticsService from "./sales-analytics.service";
import { toSummaryQuery } from "./sales-analytics-state";

export const SALES_ANALYTICS_KEY = "forecast.sales-analytics";

// FG issuance edits do not invalidate this root, so the data stays fresh for 30 s only (ui.md).
const STALE_TIME = 30_000;

// A null input gates the query with skipToken (FD10). The summary key holds the tab, the period,
// and the channels only, so a search, sort, or page change does not refetch the totals (BR8).
export const salesAnalyticsQueries = {
    list: (params: QuerySalesAnalyticsInput | null) =>
        queryOptions({
            queryKey: [SALES_ANALYTICS_KEY, "list", params],
            queryFn: params ? () => salesAnalyticsService.list(params) : skipToken,
            staleTime: STALE_TIME,
        }),
    summary: (params: QuerySalesAnalyticsInput | null) => {
        const summaryParams = params ? toSummaryQuery(params) : null;
        return queryOptions({
            queryKey: [SALES_ANALYTICS_KEY, "summary", summaryParams],
            queryFn: summaryParams ? () => salesAnalyticsService.summary(summaryParams) : skipToken,
            staleTime: STALE_TIME,
        });
    },
    channels: () => queryOptions({ queryKey: [SALES_ANALYTICS_KEY, "channels"], queryFn: () => salesAnalyticsService.channels() }),
};
