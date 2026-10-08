import type { ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import { formatProductSize } from "@/lib/utils/product-size";
import type { ExportColumnDTO, ExportRowDTO } from "@erp/shared/inventory/fg/fg.schema";
import { FG_EXPORT_COLUMN_LABELS, type ResponseFGDTO } from "../fg.schema";
import { renderCanonicalPrintHtml } from "@/lib/utils/print-report";

// Bulk row-selection print (toolbar's "N terpilih" banner) works off the
// already-fetched list rows (ResponseFGDTO), not the export/print endpoint — so
// it can only offer the subset of export columns that actually exist on that
// shape (no forecast fields, no `slug`-only-visible variants).
const BULK_PRINT_KEYS = ["code", "name", "category", "gender", "size", "uom", "status"] as const;

export function rowsFromResponseFG(
    items: ResponseFGDTO[],
): { columns: ExportColumnDTO[]; rows: ExportRowDTO[] } {
    return {
        columns: BULK_PRINT_KEYS.map((key) => ({ key, label: FG_EXPORT_COLUMN_LABELS[key] })),
        rows: items.map((fg) => ({
            code: fg.code,
            name: fg.name,
            category: fg.category ?? "—",
            gender: fg.gender,
            size: formatProductSize(fg.size),
            uom: fg.unit ?? "—",
            status: fg.status,
        })),
    };
}

/**
 * Cetak baris FG terpilih (dan kolom terpilih) sebagai tabel "spreadsheet-style"
 * di window baru. Pakai window.open + auto-trigger print, BUKAN window.print()
 * di-halaman utama (yang akan ikut print sidebar/topbar/seluruh chrome website).
 *
 * `columns`/`rows` datang dari BE `GET /inventory/fg/export/print` — kolom &
 * key yang sama persis dengan Export CSV, jadi print & export selalu konsisten.
 *
 * Kalau popup blocker aktif, kembalikan false agar caller bisa kasih warning.
 */
export function printFGList(
    columns: ExportColumnDTO[],
    rows: ExportRowDTO[],
    title = "Daftar Finished Goods",
): boolean {
    if (rows.length === 0 || columns.length === 0) return false;

    const win = window.open("", "_blank", "width=1024,height=720");
    if (!win) return false;

    const html = renderCanonicalPrintHtml({
        title,
        subtitle: "Laporan Master Data Finished Goods",
        columns,
        rows: rows.map((row) => ({ ...row, ...(typeof row.size === "number" || typeof row.size === "string" ? { size: formatProductSize(row.size) } : {}) })),
    });

    win.document.open();
    win.document.write(html);
    win.document.close();
    return true;
}


export function renderFGReport(report: ResponseTableReportDTO, preparedBy?: PrintReportIdentity): string {
    return renderCanonicalPrintHtml({ title: report.title, subtitle: "Laporan Master Data Finished Goods", columns: report.columns, rows: report.rows.map((row) => ({ ...row, ...(typeof row.size === "number" || typeof row.size === "string" ? { size: formatProductSize(row.size) } : {}) })), preparedBy });
}
