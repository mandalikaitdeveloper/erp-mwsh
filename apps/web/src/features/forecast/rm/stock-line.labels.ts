import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { anchorStockLabel } from "./anchor-role.labels";
import { formatRmQuantity } from "./recommendation-state";

type StockRow = Pick<ResponseForecastRmDTO, "current_stock" | "planning">;

/** Stock sub-line label: the anchor label ("Stok fisik" or "Stok FG"). A dual-role item counts its one balance once (IM13). */
export function stockLineLabel(row: StockRow): string {
    return anchorStockLabel(row.planning?.anchor?.role);
}

/** Recommendation and Work Order stock sub-line, for example "Stok fisik: 50". */
export function stockLineText(row: StockRow): string {
    return `${stockLineLabel(row)}: ${formatRmQuantity(row.current_stock)}`;
}
