import type { ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import type { ExportColumnDTO, ExportRowDTO } from "@erp/shared/inventory/rm/rm.schema";
import { RM_EXPORT_COLUMN_LABELS } from "../rm.schema";
import { renderCanonicalPrintHtml } from "@/lib/utils/print-report";
import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";

// Bulk row-selection print (toolbar's "N terpilih" banner) works off the
// already-fetched list rows (ResponseRMDTO), not the export/print endpoint.
const BULK_PRINT_KEYS = ["barcode", "name", "category", "unit", "minStock"] as const;

export function rowsFromResponseRM(
    items: ResponseRMDTO[],
): { columns: ExportColumnDTO[]; rows: ExportRowDTO[] } {
    return {
        columns: BULK_PRINT_KEYS.map((key) => ({ key, label: RM_EXPORT_COLUMN_LABELS[key as keyof typeof RM_EXPORT_COLUMN_LABELS] })),
        rows: items.map((rm) => ({
            barcode: rm.barcode ?? "—",
            name: rm.name,
            category: rm.raw_mat_category?.name ?? "—",
            unit: rm.unit ?? "—",
            minStock: rm.min_stock ?? "—",
        })),
    };
}

/**
 * Cetak baris RM terpilih (dan kolom terpilih) sebagai tabel "spreadsheet-style"
 * di window baru. Pakai window.open + auto-trigger print, BUKAN window.print()
 * di-halaman utama (yang akan ikut print sidebar/topbar/seluruh chrome website).
 *
 * `columns`/`rows` datang dari BE `GET /inventory/rm/export/print` — kolom &
 * key yang sama persis dengan Export CSV, jadi print & export selalu konsisten.
 *
 * Kalau popup blocker aktif, kembalikan false agar caller bisa kasih warning.
 */
export function printRMList(
    columns: ExportColumnDTO[],
    rows: ExportRowDTO[],
    title = "Daftar Raw Material",
): boolean {
    if (rows.length === 0 || columns.length === 0) return false;

    const win = window.open("", "_blank", "width=1024,height=720");
    if (!win) return false;

    const html = renderCanonicalPrintHtml({
        title,
        subtitle: "Laporan Master Data Raw Material",
        columns,
        rows,
    });

    win.document.open();
    win.document.write(html);
    win.document.close();
    return true;
}


export function renderRMReport(report: ResponseTableReportDTO, preparedBy?: PrintReportIdentity): string {
    return renderCanonicalPrintHtml({ title: report.title, subtitle: "Laporan Master Data Raw Material", columns: report.columns, rows: report.rows, preparedBy });
}
