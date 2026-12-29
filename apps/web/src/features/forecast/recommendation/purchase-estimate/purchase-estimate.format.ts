import type { SupplierCurrencyDTO } from "@erp/shared";
import { formatCurrencyAmount, formatUnitPrice } from "@/lib/utils";

/**
 * Amount with its currency code for non-IDR values. CNY and JPY share the `¥` symbol in `formatCurrencyAmount`, so the
 * symbol alone cannot identify them. Display only: the page shows the totals of the API (FD09).
 */
export const formatEstimateAmount = (amount: number, currency: SupplierCurrencyDTO): string =>
    currency === "IDR" ? formatCurrencyAmount(amount, currency) : `${formatCurrencyAmount(amount, currency)} ${currency}`;

/** Unit price keeps up to 4 decimals: a tiny per-ML or per-gram price (Rp0,09) would otherwise round to "Rp0". */
export const formatEstimateUnitPrice = (amount: number, currency: SupplierCurrencyDTO): string =>
    currency === "IDR" ? formatUnitPrice(amount, currency) : `${formatUnitPrice(amount, currency)} ${currency}`;
