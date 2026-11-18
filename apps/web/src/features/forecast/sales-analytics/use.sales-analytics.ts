import { useQuery } from "@tanstack/react-query";
import type { QuerySalesAnalyticsInput } from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import { salesAnalyticsQueries } from "./sales-analytics.queries";

// 1. READ — a null input keeps the query idle. The screen is read-only, so no WRITE or ACTION hook.
// The list key holds the page, sort, and search. The summary key does not (BR8).
export const useSalesAnalytics = (params: QuerySalesAnalyticsInput | null) => useQuery(salesAnalyticsQueries.list(params));

export const useSalesAnalyticsSummary = (params: QuerySalesAnalyticsInput | null) => useQuery(salesAnalyticsQueries.summary(params));

export const useSalesAnalyticsChannels = () => useQuery(salesAnalyticsQueries.channels());
