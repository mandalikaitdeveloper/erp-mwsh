import type {
    QuerySalesAnalyticsInput,
    QuerySalesAnalyticsSummaryInput,
    ResponseSalesAnalyticsChannelListDTO,
    ResponseSalesAnalyticsListDTO,
    ResponseSalesAnalyticsSummaryDTO,
} from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import { apiFetch } from "@/lib/api";

const BASE = "/forecast/sales-analytics";

export const list = (params: QuerySalesAnalyticsInput): Promise<ResponseSalesAnalyticsListDTO> =>
    apiFetch<ResponseSalesAnalyticsListDTO>(BASE, { searchParams: params });

export const summary = (params: QuerySalesAnalyticsSummaryInput): Promise<ResponseSalesAnalyticsSummaryDTO> =>
    apiFetch<ResponseSalesAnalyticsSummaryDTO>(`${BASE}/summary`, { searchParams: params });

export const channels = (): Promise<ResponseSalesAnalyticsChannelListDTO> =>
    apiFetch<ResponseSalesAnalyticsChannelListDTO>(`${BASE}/channels`);
