import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { anchorStockLabel } from "./anchor-role.labels";
import { formatRmQuantity } from "./recommendation-state";

type StockRow = Pick<ResponseForecastRmDTO, "current_stock" | "paired_fg_stock" | "planning">;

/**
 * The parts of a summed `current_stock` (paired-fg-stock ui.md items 1, 2, 4): "RM <x> + FG <y>", where y is the
 * FG contribution in RM units. Null on a row without `paired_fg_stock` and on an anchor row (item 8).
 */
export function pairedFgStockBreakdown(row: StockRow, format: (value: number) => string = formatRmQuantity): string | null {
    if (!row.paired_fg_stock || row.planning?.anchor) return null;
    return `RM ${format(row.paired_fg_stock.rm_stock)} + FG ${format(row.paired_fg_stock.fg_stock)}`;
}

/** Stock sub-line label: "Stok" when the stock holds RM and FG, else the anchor label ("Stok fisik" or "Stok FG"). */
export function stockLineLabel(row: StockRow): string {
    return pairedFgStockBreakdown(row) ? "Stok" : anchorStockLabel(row.planning?.anchor?.role);
}

/** Recommendation and Work Order stock sub-line: "Stok: 890 (RM 0 + FG 890)", or "Stok fisik: 50" without paired FG stock. */
export function stockLineText(row: StockRow): string {
    const breakdown = pairedFgStockBreakdown(row);
    return `${stockLineLabel(row)}: ${formatRmQuantity(row.current_stock)}${breakdown ? ` (${breakdown})` : ""}`;
}
