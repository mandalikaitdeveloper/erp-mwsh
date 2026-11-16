import type {
    QuerySalesAnalyticsInput,
    QuerySalesAnalyticsSummaryInput,
} from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";

/** The summary takes the tab, the period, and the channels only. Search, sort, and paging stay out (BR8). */
export function toSummaryQuery({
    tab,
    start_year,
    start_month,
    end_year,
    end_month,
    channel_codes,
}: QuerySalesAnalyticsInput): QuerySalesAnalyticsSummaryInput {
    return { tab, start_year, start_month, end_year, end_month, channel_codes };
}
