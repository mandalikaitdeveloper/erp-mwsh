import {
    RequestSalesAnalyticsReportSchema,
    ResponseSalesAnalyticsReportSchema,
    type QuerySalesAnalyticsInput,
    type QuerySalesAnalyticsSummaryInput,
    type RequestSalesAnalyticsReportDTO,
    type ResponseSalesAnalyticsChannelListDTO,
    type ResponseSalesAnalyticsListDTO,
    type ResponseSalesAnalyticsReportDTO,
    type ResponseSalesAnalyticsSummaryDTO,
} from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";

const BASE = "/forecast/sales-analytics";

export const list = (params: QuerySalesAnalyticsInput): Promise<ResponseSalesAnalyticsListDTO> =>
    apiFetch<ResponseSalesAnalyticsListDTO>(BASE, { searchParams: params });

export const summary = (params: QuerySalesAnalyticsSummaryInput): Promise<ResponseSalesAnalyticsSummaryDTO> =>
    apiFetch<ResponseSalesAnalyticsSummaryDTO>(`${BASE}/summary`, { searchParams: params });

export const channels = (): Promise<ResponseSalesAnalyticsChannelListDTO> =>
    apiFetch<ResponseSalesAnalyticsChannelListDTO>(`${BASE}/channels`);

// The report request schema turns `channel_codes` from a comma string into an array. The wire carries the
// string, so these functions check the body with the schema and send the body as it is, not the parsed copy.
const checked = (body: RequestSalesAnalyticsReportDTO): RequestSalesAnalyticsReportDTO => {
    RequestSalesAnalyticsReportSchema.parse(body);
    return body;
};

export const exportReportCsv = async (body: RequestSalesAnalyticsReportDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/report/csv`, { method: "POST", json: checked(body) });

export const report = async (body: RequestSalesAnalyticsReportDTO): Promise<ResponseSalesAnalyticsReportDTO> =>
    ResponseSalesAnalyticsReportSchema.parse(await apiFetch<unknown>(`${BASE}/report/print`, { method: "POST", json: checked(body) }));
