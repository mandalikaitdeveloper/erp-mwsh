import { renderCanonicalPrintHtml } from "@/lib/utils/print-report";
import type { PrintReportColumn } from "@/lib/utils/print-report";
import type { ResponseFGIssuanceDTO, ResponseFGIssuanceRekapDTO } from "@erp/shared/inventory/issuance/fg/issuance.schema";

function openPrintWindow(title: string, subtitle: string, columns: PrintReportColumn[], rows: Record<string, unknown>[]): boolean {
    const win = window.open("", "_blank", "width=1024,height=720");
    if (!win) return false;
    win.document.open();
    win.document.write(renderCanonicalPrintHtml({ title, subtitle, columns, rows }));
    win.document.close();
    return true;
}

export function printFGIssuanceList(items: ResponseFGIssuanceDTO[], channelCodes: string[]): boolean {
    if (items.length === 0) return false;
    const columns: PrintReportColumn[] = [
        { key: "fg_code", label: "KODE FG" },
        { key: "fg_name", label: "NAMA PRODUK" },
        ...channelCodes.map((code) => ({ key: code, label: code })),
        { key: "total_qty", label: "TOTAL QTY" },
        { key: "locked", label: "LOCKED" },
    ];
    const rows = items.map((item) => {
        const row: Record<string, unknown> = { fg_code: item.fg_code, fg_name: item.fg_name, total_qty: item.total_qty, locked: item.locked_at ? `YA (${item.locked_by ?? "-"})` : "-" };
        for (const ch of item.channels) row[ch.code] = item.period_qtys.reduce((sum, p) => sum + p.qty, 0);
        return row;
    });
    return openPrintWindow("Laporan Pengeluaran Finished Good", `${items.length} produk FG`, columns, rows);
}

export function printFGIssuanceRekap(items: ResponseFGIssuanceRekapDTO[], channelCodes: string[]): boolean {
    if (items.length === 0) return false;
    const columns: PrintReportColumn[] = [
        { key: "fg_code", label: "KODE FG" },
        { key: "fg_name", label: "NAMA PRODUK" },
        ...channelCodes.map((code) => ({ key: code, label: code })),
        { key: "total_qty", label: "TOTAL QTY" },
        { key: "locked", label: "LOCKED" },
    ];
    const rows = items.map((item) => {
        const row: Record<string, unknown> = { fg_code: item.fg_code, fg_name: item.fg_name, total_qty: item.total_qty, locked: item.locked_at ? `YA (${item.locked_by ?? "-"})` : "-" };
        for (const ch of item.channels) row[ch.channel_code] = ch.qty;
        return row;
    });
    return openPrintWindow("Laporan Rekap Pengeluaran Finished Good", `${items.length} produk FG`, columns, rows);
}
