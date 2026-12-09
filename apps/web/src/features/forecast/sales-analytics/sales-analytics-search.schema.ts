import { parseListSearch } from "@/lib/list-search";
import {
    QuerySalesAnalyticsSchema,
    type QuerySalesAnalyticsDTO,
} from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";

/**
 * The URL search of `/forecast/sales-analytics`. The shared query schema validates it. Its
 * `channel_codes` output is an array; the URL keeps the comma string, so the search type does too (FD04).
 */
export type SalesAnalyticsSearch = Omit<QuerySalesAnalyticsDTO, "channel_codes"> & { channel_codes?: string };

export function parseSalesAnalyticsSearch(search: Record<string, unknown>): SalesAnalyticsSearch {
    const { channel_codes, ...rest } = parseListSearch(QuerySalesAnalyticsSchema, search);
    return channel_codes ? { ...rest, channel_codes: channel_codes.join(",") } : rest;
}
