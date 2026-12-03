import { RequestFgRecommendationReportSchema, FgRecommendationReportColumnSchema, type RequestFgRecommendationReportDTO, type ResponseFgRecommendationReportDTO, type FgRecommendationReportColumnDTO } from "@erp/shared/forecast/fg-recommendation/fg-recommendation.schema";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import { renderTableReport } from "@/lib/utils/table-report";
import * as service from "./fg-recommendation.service";
import type { QueryFgRecommendationDTO } from "@erp/shared/forecast/fg-recommendation/fg-recommendation.schema";

export function buildFgRecommendationReportRequest(scope: "ALL" | "SELECTED", query: QueryFgRecommendationDTO, ids: readonly string[], visibleIds?: readonly string[]): RequestFgRecommendationReportDTO {
  const columns = (visibleIds ?? []).filter((id): id is FgRecommendationReportColumnDTO => FgRecommendationReportColumnSchema.safeParse(id).success);
  const body = scope === "SELECTED"
    ? { scope, query: { search: query.search, start_month: query.start_month, start_year: query.start_year, horizon: query.horizon, po_months: query.po_months }, selected_ids: [...new Set(ids)], ...(columns.length ? { columns: [...new Set(columns)] } : {}) }
    : { scope, query: { search: query.search, start_month: query.start_month, start_year: query.start_year, horizon: query.horizon, po_months: query.po_months }, ...(columns.length ? { columns: [...new Set(columns)] } : {}) };
  return RequestFgRecommendationReportSchema.parse(body);
}
export function useActionFgRecommendationReport() {
  return useActionTableReport<RequestFgRecommendationReportDTO, ResponseFgRecommendationReportDTO>({ csv: service.exportReportCsv, report: service.report, filename: "rekomendasi-fg.csv", render: renderTableReport });
}
export type FgRecommendationPreparedBy = PrintReportIdentity;
export { useTableReportSelection };
