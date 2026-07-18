import type { ExportColumnDTO, ExportRowDTO } from "../supplier.schema";
import { renderCanonicalPrintHtml } from "@/lib/utils/print-report";

export function printSupplierList(
    columns: ExportColumnDTO[],
    rows: ExportRowDTO[],
    title = "Daftar Supplier",
): boolean {
    if (rows.length === 0 || columns.length === 0) return false;

    const win = window.open("", "_blank", "width=1024,height=720");
    if (!win) return false;

    const html = renderCanonicalPrintHtml({
        title,
        subtitle: "Laporan Master Data Supplier",
        columns,
        rows,
    });

    win.document.open();
    win.document.write(html);
    win.document.close();
    return true;
}

