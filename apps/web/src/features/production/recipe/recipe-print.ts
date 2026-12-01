import type { ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import { renderCanonicalPrintHtml, type PrintReportIdentity } from "@/lib/utils/print-report";

export const PRODUCTION_RECIPE_PRINT_TITLE = "Resep (BOM)";
export const PRODUCTION_RECIPE_PRINT_SUBTITLE = "Resep dan seluruh baris bahan";

// The rows and columns come from the server report, which holds no DESCRIPTION column (BR15).
// The flag shows as "Ya" or "Tidak" in the Indonesian print, as the legacy print did.
export function renderProductionRecipePrint(report: ResponseTableReportDTO, preparedBy?: PrintReportIdentity): string {
    return renderCanonicalPrintHtml({
        title: PRODUCTION_RECIPE_PRINT_TITLE,
        subtitle: PRODUCTION_RECIPE_PRINT_SUBTITLE,
        columns: report.columns,
        rows: report.rows.map((row) => ({
            ...row,
            use_size_calc: typeof row.use_size_calc === "boolean" ? (row.use_size_calc ? "Ya" : "Tidak") : row.use_size_calc,
        })),
        preparedBy,
    });
}
