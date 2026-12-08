import { useActionTableReport } from "@/hooks/use-table-report-actions";
import { RequestForecastReportSchema, type QueryForecastDTO } from "@erp/shared/forecast/forecast.schema";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import { renderForecastTableReport } from "./components/forecast-print";
import * as service from "./forecast.service";

type ReportOptions = { scope: "ALL" | "SELECTED"; query: QueryForecastDTO; columnIds: readonly string[]; selectedIds: readonly string[]; exportMode?: "PURE" | "DISPLAY"; preparedBy?: PrintReportIdentity };
export function buildForecastTableReportRequest(options: ReportOptions) {
    const query = options.query;
    return RequestForecastReportSchema.parse({
        scope: options.scope,
        query: { search: query.search, status: query.status, sortBy: query.sortBy, sortOrder: query.sortOrder, horizon: query.horizon, sales_history_view: query.sales_history_view, start_month: query.start_month, start_year: query.start_year, month: query.month, year: query.year, is_others: query.is_others, ...(query.exclude_store_safety ? { exclude_store_safety: true } : {}), export_mode: options.exportMode ?? query.export_mode },
        columns: [...new Set(options.columnIds.filter(id => id !== "select" && id !== "actions"))],
        ...(options.scope === "SELECTED" ? { selected_ids: [...new Set(options.selectedIds)] } : {}),
    });
}
export function useActionForecastReport(others = false) {
    const actions = useActionTableReport({ csv: others ? service.exportOthersReportCsv : service.exportReportCsv, report: others ? service.othersReport : service.report, filename: others ? "forecast-others.csv" : "forecast-fg.csv", render: renderForecastTableReport });
    return {
        exportCsv: (options: ReportOptions) => actions.exportCsvSnapshot(() => buildForecastTableReportRequest(options)),
        printPdf: (options: ReportOptions) => actions.printPdfSnapshot(() => buildForecastTableReportRequest(options), options.preparedBy),
        isPending: actions.isPending,
    };
}
