import { format, parseISO } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { conditionDateBounds } from "@erp/shared/warehouse/item-stock/condition/condition-date";

/** The date window of the item stock documents (not after today, not before six months back). The server stays the authority. */
export function isItemStockDateDisabled(date: Date, today: string): boolean {
    const bounds = conditionDateBounds(today);
    const value = format(date, "yyyy-MM-dd");
    return value < bounds.min || value > bounds.max;
}

/** A plain date ("2026-12-01") as "01 Des 2026" (DS-T03). The string has no time zone, so the day never shifts. */
export function formatItemStockDay(value: string): string {
    return format(parseISO(value), "dd MMM yyyy", { locale: localeId });
}
