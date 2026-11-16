import type {
    QuerySalesAnalyticsInput,
    QuerySalesAnalyticsSummaryInput,
} from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import type { SalesAnalyticsSearch } from "./sales-analytics-search.schema";

/** The list query is the URL search as it stands. */
export function toListQuery(search: SalesAnalyticsSearch): QuerySalesAnalyticsInput {
    return { ...search };
}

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

/**
 * The filter fields that decide the row selection of the report. A change of one of them clears
 * the selection; a sort or page change keeps it (`docs/modules/table-reports.md`).
 */
export function toSelectionQuery({ search, ...rest }: QuerySalesAnalyticsInput): Omit<QuerySalesAnalyticsInput, "sort_by" | "sort_order" | "page" | "take"> {
    return { ...toSummaryQuery(rest), search };
}
