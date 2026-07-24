import { renderCanonicalPrintHtml } from "@/lib/utils/print-report";
import type { PrintReportColumn } from "@/lib/utils/print-report";
import type { ResponseRMIssuanceDTO, ResponseRMIssuanceRekapDTO } from "@erp/shared/inventory/issuance/rm/issuance.schema";

function openPrintWindow(title: string, subtitle: string, columns: PrintReportColumn[], rows: Record<string, unknown>[]): boolean {
    const win = window.open("", "_blank", "width=1024,height=720");
    if (!win) return false;
    win.document.open();
    win.document.write(renderCanonicalPrintHtml({ title, subtitle, columns, rows }));
    win.document.close();
    return true;
}

export function printRMIssuanceList(items: ResponseRMIssuanceDTO[], channelCodes: string[]): boolean {
    if (items.length === 0) return false;
    const columns: PrintReportColumn[] = [
        { key: "rm_barcode", label: "BARCODE" },
        { key: "rm_name", label: "NAMA MATERIAL" },
        { key: "rm_unit", label: "UOM" },
        ...channelCodes.map((code) => ({ key: code, label: code })),
        { key: "total_qty", label: "TOTAL QTY" },
        { key: "locked", label: "LOCKED" },
    ];
    const rows = items.map((item) => {
        const row: Record<string, unknown> = { rm_barcode: item.rm_barcode, rm_name: item.rm_name, rm_unit: item.rm_unit ?? "-", total_qty: item.total_qty, locked: item.locked_at ? `YA (${item.locked_by ?? "-"})` : "-" };
        for (const ch of item.channels) row[ch.code] = item.period_qtys.reduce((sum, p) => sum + p.qty, 0);
        return row;
    });
    return openPrintWindow("Laporan Pengeluaran Raw Material", `${items.length} material RM`, columns, rows);
}

export function printRMIssuanceRekap(items: ResponseRMIssuanceRekapDTO[], channelCodes: string[]): boolean {
    if (items.length === 0) return false;
    const columns: PrintReportColumn[] = [
        { key: "rm_barcode", label: "BARCODE" },
        { key: "rm_name", label: "NAMA MATERIAL" },
        { key: "rm_unit", label: "UOM" },
        ...channelCodes.map((code) => ({ key: code, label: code })),
        { key: "total_qty", label: "TOTAL QTY" },
        { key: "locked", label: "LOCKED" },
    ];
    const rows = items.map((item) => {
        const row: Record<string, unknown> = { rm_barcode: item.rm_barcode, rm_name: item.rm_name, rm_unit: item.rm_unit ?? "-", total_qty: item.total_qty, locked: item.locked_at ? `YA (${item.locked_by ?? "-"})` : "-" };
        for (const ch of item.channels) row[ch.channel_code] = ch.qty;
        return row;
    });
    return openPrintWindow("Laporan Rekap Pengeluaran Raw Material", `${items.length} material RM`, columns, rows);
}
