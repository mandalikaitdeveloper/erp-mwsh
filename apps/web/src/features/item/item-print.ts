import type { ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import { renderCanonicalPrintHtml, type PrintReportIdentity } from "@/lib/utils/print-report";

type ReportRow = ResponseTableReportDTO["rows"][number];

/** A boolean cell prints as Ya or Tidak (user D3). The CSV keeps TRUE and FALSE, so it imports again. */
const printRow = (row: ReportRow): ReportRow =>
  Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof value === "boolean" ? (value ? "Ya" : "Tidak") : value]));

/** Print HTML of an item table report. renderCanonicalPrintHtml escapes every cell (FS03). */
export function renderItemReport(report: ResponseTableReportDTO, preparedBy?: PrintReportIdentity): string {
  return renderCanonicalPrintHtml({
    title: report.title,
    subtitle: "Laporan Master Data Item",
    columns: report.columns,
    rows: report.rows.map(printRow),
    preparedBy,
  });
}
