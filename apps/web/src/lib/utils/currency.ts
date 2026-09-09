import type { SupplierCurrencyDTO } from "@erp/shared";

export const CURRENCY_SYMBOL: Record<SupplierCurrencyDTO, string> = {
    IDR: "Rp",
    USD: "$",
    EUR: "€",
    CNY: "¥",
    JPY: "¥",
};

// Currency-aware amount with the symbol prefixed directly (no space):
// IDR → "Rp1.000", USD → "$1.000", EUR → "€1.000", CNY/JPY → "¥1.000".
// Foreign currencies keep up to 2 fraction digits; IDR stays whole.
export const formatCurrencyAmount = (
    amount: number,
    currency: SupplierCurrencyDTO,
): string =>
    `${CURRENCY_SYMBOL[currency]}${amount.toLocaleString("id-ID", {
        minimumFractionDigits: currency === "IDR" ? 0 : 2,
        maximumFractionDigits: currency === "IDR" ? 0 : 2,
    })}`;

export const formatIdr = (amount: number): string =>
    `Rp${amount.toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;
