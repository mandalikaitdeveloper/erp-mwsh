import { useActionTableReport } from "@/hooks/use-table-report-actions";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import { RequestForecastRmReportSchema, type QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import * as rmService from "./rm.service";
import { visibleRmPlanningColumns, renderRmPlanningTableReport } from "./planning-report";
import { isMasterRmColumn } from "./master-columns";

type ReportOptions = { scope?: "ALL" | "SELECTED"; query: QueryForecastRmDTO; columnIds: readonly string[]; selectedSlugs: readonly string[]; preparedBy?: PrintReportIdentity };
export function buildRmPlanningTableReportRequest(options: ReportOptions) {
    const query = options.query;
    const scope = options.scope ?? "ALL";
    return RequestForecastRmReportSchema.parse({
        scope,
        query: { search: query.search, status: query.status, sortBy: query.sortBy, sortOrder: query.sortOrder, group: query.group, visibility: query.visibility, work_order_review: query.work_order_review, horizon: query.horizon, start_month: query.start_month, start_year: query.start_year, month: query.month, year: query.year, po_months: query.po_months, is_others: query.is_others, export_mode: "table" },
        columns: visibleRmPlanningColumns(options.columnIds).filter(id => query.group !== undefined || isMasterRmColumn(id)),
        ...(scope === "SELECTED" ? { selected_ids: [...new Set(options.selectedSlugs)] } : {}),
    });
}
export function useActionRmPlanningReport() {
    const actions = useActionTableReport({ csv: rmService.exportReportCsv, report: rmService.report, filename: "rm-recommendation.csv", render: renderRmPlanningTableReport });
    return {
        exportCsv: (options: ReportOptions) => actions.exportCsvSnapshot(() => buildRmPlanningTableReportRequest(options)),
        printPdf: (options: ReportOptions) => actions.printPdfSnapshot(() => buildRmPlanningTableReportRequest(options), options.preparedBy),
        isPending: actions.isPending,
    };
}
