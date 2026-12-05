import { formatNumber } from "@/lib/utils";

/** The count and the whole quantity of the lines. A blank or bad quantity counts as 0 (the schema refuses it before the send). */
export function outletReturnTotals(lines: ReadonlyArray<{ qty: string }>): { count: number; qty: number } {
    return { count: lines.length, qty: lines.reduce((sum, line) => sum + (Number.isInteger(Number(line.qty)) ? Number(line.qty) : 0), 0) };
}

/** The confirmation of a receipt (ui.md S7e, Elements: Retur Outlet): a receipt changes stock. */
export function outletReturnConfirmText(totals: { count: number; qty: number }, locationName: string): string {
    return `Terima ${totals.count} barang (${formatNumber(totals.qty)} total) ke Gudang Return ${locationName}?`;
}
