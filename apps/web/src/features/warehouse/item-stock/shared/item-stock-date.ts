import { format } from "date-fns";
import { conditionDateBounds } from "@erp/shared/warehouse/item-stock/condition/condition-date";

/** The date window of the item stock documents (not after today, not before six months back). The server stays the authority. */
export function isItemStockDateDisabled(date: Date, today: string): boolean {
    const bounds = conditionDateBounds(today);
    const value = format(date, "yyyy-MM-dd");
    return value < bounds.min || value > bounds.max;
}
