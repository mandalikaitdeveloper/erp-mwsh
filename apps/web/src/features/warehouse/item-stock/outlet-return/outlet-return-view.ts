import { formatNumber } from "@/lib/utils";

/** The count and the whole quantity of the lines. A blank or bad quantity counts as 0 (the schema refuses it before the send). */
export function outletReturnTotals(lines: ReadonlyArray<{ qty: string }>): { count: number; qty: number } {
    return { count: lines.length, qty: lines.reduce((sum, line) => sum + (Number.isInteger(Number(line.qty)) ? Number(line.qty) : 0), 0) };
}

/** "Periksa Data": the list filtered by the chosen outlet, so the user can see whether the receipt was saved. Without an outlet it is the plain list. */
export function outletReturnCheckUrl(outletCode: string | undefined): string {
    const base = "/warehouse/item-stock/fg/outlet-return";
    return outletCode ? `${base}?${new URLSearchParams({ search: outletCode })}` : base;
}

/** The confirmation of a receipt (ui.md S7e, Elements: Retur Outlet): a receipt changes stock. */
export function outletReturnConfirmText(totals: { count: number; qty: number }, locationName: string): string {
    return `Terima ${totals.count} barang (${formatNumber(totals.qty)} total) ke Gudang Return ${locationName}?`;
}
