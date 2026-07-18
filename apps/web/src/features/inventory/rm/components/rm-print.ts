import type { ExportColumnDTO, ExportRowDTO } from "@erp/shared/inventory/rm/rm.schema";
import { renderCanonicalPrintHtml } from "@/lib/utils/print-report";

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

