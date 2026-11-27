import type { ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import { renderCanonicalPrintHtml, type PrintReportIdentity } from "@/lib/utils/print-report";

/** Print HTML of an item table report. renderCanonicalPrintHtml escapes every cell (FS03). */
export function renderItemReport(report: ResponseTableReportDTO, preparedBy?: PrintReportIdentity): string {
  return renderCanonicalPrintHtml({
    title: report.title,
    subtitle: "Laporan Master Data Item",
    columns: report.columns,
    rows: report.rows,
    preparedBy,
  });
}
