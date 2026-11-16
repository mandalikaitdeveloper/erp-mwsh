import { ResponseSalesAnalyticsReportSchema } from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import type { ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import { renderCanonicalPrintHtml, type PrintReportIdentity } from "@/lib/utils/print-report";
import { formatMomPercent, formatMonthLong } from "../sales-analytics-format";

const isMomKey = (key: string): boolean => key.startsWith("mom_");

type Cells = Record<string, string | number | boolean | null>;

/** The server rounds the MoM; the print only adds the sign and the decimal comma. */
const formatCells = (cells: Cells): Cells =>
    Object.fromEntries(Object.entries(cells).map(([key, value]) => [key, isMomKey(key) && typeof value === "number" ? formatMomPercent(value) : value]));

/**
 * Prints the FG rows, then the TOTAL ALL row from `total_row` (BR12). The renderer shows server
 * values. It computes no quantity, MoM, or total. The shared print layout numbers the total row too.
 */
export function renderSalesAnalyticsReport(input: ResponseTableReportDTO, preparedBy?: PrintReportIdentity): string {
    const report = ResponseSalesAnalyticsReportSchema.parse(input);
    const first = report.periods[0];
    const last = report.periods.at(-1);
    return renderCanonicalPrintHtml({
        title: report.title,
        subtitle: first && last ? `${formatMonthLong(first)} – ${formatMonthLong(last)}` : undefined,
        columns: report.columns,
        rows: [...report.rows.map(formatCells), formatCells(report.total_row)],
        preparedBy,
    });
}
