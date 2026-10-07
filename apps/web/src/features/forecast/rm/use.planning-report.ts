import { useMutation } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import type { QueryForecastRmDTO, ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import * as planningService from "./planning.service";
import * as rmService from "./rm.service";
import { buildRmPlanningReportQuery, renderRmPlanningReport } from "./planning-report";

type ReportOptions = { query: QueryForecastRmDTO; columnIds: readonly string[]; selectedSlugs: readonly string[]; preparedBy?: PrintReportIdentity };

export function useActionRmPlanningReport() {
    const setError = useSetAtom(errorAtom);
    const csv = useMutation<Blob, ApiClientError, QueryForecastRmDTO>({ mutationFn: (query) => rmService.exportCsv(query) });
    const report = useMutation<ResponseForecastRmDTO[], ApiClientError, QueryForecastRmDTO>({ mutationFn: (query) => planningService.report(query) });
    const handleError = (error: unknown) => setError({ message: error instanceof Error ? error.message : "Gagal membuat laporan RM" });
    const exportCsv = async (options: ReportOptions): Promise<void> => {
        try {
            const query = buildRmPlanningReportQuery(options.query, options.columnIds, options.selectedSlugs);
            const blob = await csv.mutateAsync(query);
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            try {
                anchor.href = url;
                anchor.download = `rm-recommendation-${query.start_year ?? query.year ?? ""}-${query.start_month ?? query.month ?? ""}.csv`;
                document.body.appendChild(anchor);
                anchor.click();
            } finally { anchor.remove(); URL.revokeObjectURL(url); }
        } catch (error) { handleError(error); }
    };
    const printPdf = async (options: ReportOptions): Promise<void> => {
        let popup: Window | null = null;
        try {
            // Open in the click's synchronous stack so browser popup protection permits it.
            popup = window.open("", "_blank");
            if (!popup) throw new ApiClientError(0, "Izinkan pop-up untuk mencetak laporan RM");
            popup.opener = null;
            const query = buildRmPlanningReportQuery(options.query, options.columnIds, options.selectedSlugs);
            const rows = await report.mutateAsync(query);
            if (popup.closed) return;
            popup.document.write(renderRmPlanningReport(rows, query, options.columnIds, options.preparedBy));
            popup.document.close();
            popup.focus();
        } catch (error) { popup?.close(); handleError(error); }
    };
    return { exportCsv, printPdf, isPending: csv.isPending || report.isPending };
}
