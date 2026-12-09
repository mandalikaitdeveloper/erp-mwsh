import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { formatRmQuantity } from "./recommendation-state";

/** Stock sub-line of a Recommendation row: one live total, "Stok: 73" (BR8). No breakdown, no earlier balance. */
export function stockLineText(row: Pick<ResponseForecastRmDTO, "current_stock">): string {
    return `Stok: ${formatRmQuantity(row.current_stock)}`;
}

/** Item unit name for a quantity suffix; neutral text when the item has no unit. */
export const stockUnitLabel = (uom: string | null | undefined): string =>
    uom?.trim() ? uom.trim() : "satuan stok item";
