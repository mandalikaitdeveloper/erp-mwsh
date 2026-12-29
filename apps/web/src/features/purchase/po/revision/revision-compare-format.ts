import type { SupplierCurrencyDTO } from "@erp/shared";
import type { PurchaseOrderRevisionChangeDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { formatQuantity } from "@/lib/utils";
import { formatCurrencyAmount, formatExchangeRate, formatUnitPrice } from "@/lib/utils/currency";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/;
const EMPTY_TEXT = "—";

/** "1 Feb 2027": a calendar day is read in UTC, as the server stores it. */
export const formatCompareDate = (value: Date | string): string => {
    const date = typeof value === "string" ? new Date(value) : value;
    if (Number.isNaN(date.getTime())) return EMPTY_TEXT;
    return date.toLocaleDateString("id-ID", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
};

/** "30%" and "12,5%": a payment term percent keeps no trailing zeros. */
export const formatPercentText = (value: number): string => `${formatQuantity(value, 4)}%`;

/**
 * One before or after value of a compare row (BR19). The wire sends a bare string, number, boolean, or null, so the field `key`
 * picks the number style: a price, an amount in the PO currency, a rate, a percent, or a quantity. An ISO date string reads as a date.
 */
export function formatCompareValue(change: Pick<PurchaseOrderRevisionChangeDTO, "key">, value: PurchaseOrderRevisionChangeDTO["before"], currency: SupplierCurrencyDTO): string {
    if (value === null) return EMPTY_TEXT;
    if (typeof value === "boolean") return value ? "Ya" : "Tidak";
    if (typeof value === "string") return ISO_DATE.test(value) ? formatCompareDate(value) : value;
    const key = change.key.toLowerCase();
    if (key.includes("price")) return formatUnitPrice(value, currency);
    if (key.includes("rate")) return formatExchangeRate(value);
    if (key.includes("percent")) return formatPercentText(value);
    if (key.includes("amount") || key.includes("total") || key.includes("payable")) return formatCurrencyAmount(value, currency);
    return formatQuantity(value, 4);
}
