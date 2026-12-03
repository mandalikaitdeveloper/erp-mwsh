import type { PaginatedResponse } from "@erp/shared";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import { RequestFgRecommendationReportSchema, ResponseFgRecommendationReportSchema, ResponseFgRecommendationSchema, type QueryFgRecommendationDTO, type RequestFgRecommendationReportDTO, type ResponseFgRecommendationDTO, type ResponseFgRecommendationReportDTO, type ResponseFgRecommendationRowDTO } from "@erp/shared/forecast/fg-recommendation/fg-recommendation.schema";

const BASE = "/forecast/fg-recommendation";
export const list = async (query: QueryFgRecommendationDTO): Promise<PaginatedResponse<ResponseFgRecommendationRowDTO, QueryFgRecommendationDTO>> => {
  const response = ResponseFgRecommendationSchema.parse(await apiFetch<unknown>(BASE, { searchParams: query })) as ResponseFgRecommendationDTO;
  return response;
};

const checkedReport = (body: RequestFgRecommendationReportDTO): RequestFgRecommendationReportDTO => {
  RequestFgRecommendationReportSchema.parse(body);
  return body;
};
export const exportReportCsv = (body: RequestFgRecommendationReportDTO): Promise<Blob> => apiFetchBlob(`${BASE}/report/csv`, { method: "POST", json: checkedReport(body) });
export const report = async (body: RequestFgRecommendationReportDTO): Promise<ResponseFgRecommendationReportDTO> => ResponseFgRecommendationReportSchema.parse(await apiFetch<unknown>(`${BASE}/report/print`, { method: "POST", json: checkedReport(body) }));
