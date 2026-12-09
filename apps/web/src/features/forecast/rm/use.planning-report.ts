import { useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import { RequestForecastRmReportSchema, type QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import * as rmService from "./rm.service";
import { visibleRmPlanningColumns, renderRmPlanningTableReport } from "./planning-report";
import { isMasterRmColumn } from "./master-columns";
import { printTableReportInHost } from "@/lib/utils/print-host";
import type { QueryRmSignOffDTO, ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { rmSignOffQueries } from "./sign-off/sign-off.queries";

type ReportOptions = { scope?: "ALL" | "SELECTED"; query: QueryForecastRmDTO; columnIds: readonly string[]; selectedItemIds: readonly string[]; preparedBy?: PrintReportIdentity;
    /** The Recommendation unit of the group. The print reads a fresh sign-off of it right before it opens (BR17). Master RM has none. */
    signOffUnit?: QueryRmSignOffDTO | null };
export function buildRmPlanningTableReportRequest(options: ReportOptions) {
    const query = options.query;
    const scope = options.scope ?? "ALL";
    return RequestForecastRmReportSchema.parse({
        scope,
        query: { search: query.search, status: query.status, sortBy: query.sortBy, sortOrder: query.sortOrder, group: query.group, visibility: query.visibility, work_order_review: query.work_order_review, category_slugs: query.category_slugs, horizon: query.horizon, sales_history_view: query.sales_history_view, start_month: query.start_month, start_year: query.start_year, month: query.month, year: query.year, po_months: query.po_months, is_others: query.is_others, ...(query.temporary_view ? { temporary_view: true } : {}), export_mode: "table" },
        columns: visibleRmPlanningColumns(options.columnIds).filter(id => query.group !== undefined || isMasterRmColumn(id)),
        ...(scope === "SELECTED" ? { selected_ids: [...new Set(options.selectedItemIds)] } : {}),
    });
}
/**
 * The table holds only part of the unit: a selection, or a filter that narrows the rows (F2). Hidden RMs count in the unit,
 * so any visibility but ALL is partial; an undefined visibility is ALL, the backend default (rm-forecast.read.shared.ts:403).
 */
export const isPartialRmPrint = (options: Pick<ReportOptions, "scope" | "query">): boolean =>
    options.scope === "SELECTED" || (options.query.visibility ?? "ALL") !== "ALL" || Boolean(options.query.search || options.query.status || options.query.work_order_review || options.query.category_slugs?.length);

export function useActionRmPlanningReport() {
    const queryClient = useQueryClient();
    const unitRef = useRef<QueryRmSignOffDTO | null>(null);
    const signOffRef = useRef<ResponseSignOffDTO | undefined>(undefined);
    const partialRef = useRef(false);
    // The report and the fresh sign-off load together, so the presigned image URLs are new when the print opens.
    // The busy guard of useActionTableReport keeps one print at a time, so the refs are safe.
    const report = async (body: Parameters<typeof rmService.report>[0]) => {
        const unit = unitRef.current;
        const [data, signOff] = await Promise.all([
            rmService.report(body),
            unit ? queryClient.query({ ...rmSignOffQueries.view(unit), staleTime: 0 }) : Promise.resolve(undefined),
        ]);
        signOffRef.current = signOff;
        return data;
    };
    const render = (data: Parameters<typeof renderRmPlanningTableReport>[0], preparedBy?: PrintReportIdentity): string =>
        renderRmPlanningTableReport(data, preparedBy, signOffRef.current, partialRef.current);
    // The RM print runs in a noopener host tab, so its print dialog does not freeze the ERP tab.
    const actions = useActionTableReport({ csv: rmService.exportReportCsv, report, filename: "rm-recommendation.csv", render, print: printTableReportInHost });
    return {
        exportCsv: (options: ReportOptions) => actions.exportCsvSnapshot(() => buildRmPlanningTableReportRequest(options)),
        printPdf: (options: ReportOptions) => {
            unitRef.current = options.signOffUnit ?? null;
            partialRef.current = isPartialRmPrint(options);
            return actions.printPdfSnapshot(() => buildRmPlanningTableReportRequest(options), options.preparedBy);
        },
        isPending: actions.isPending,
    };
}
