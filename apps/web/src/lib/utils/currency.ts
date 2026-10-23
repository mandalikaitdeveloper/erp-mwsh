import type { SupplierCurrencyDTO } from "@erp/shared";
import { UNIT_PRICE_DECIMALS } from "@erp/shared/lib/unit-price";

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

// Exchange rates keep up to 6 decimals (Decimal(18,6)); the default 3-digit locale format would hide a valid change.
export const formatExchangeRate = (rate: number): string =>
    rate.toLocaleString("id-ID", { maximumFractionDigits: 6 });

export const formatIdr = (amount: number): string =>
    `Rp${amount.toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;

// Unit prices carry up to 4 decimals (Decimal(20,4)); amounts stay at 2. Shown with 2–4 decimals and no
// trailing zeros ($12,50 · $0,0035); a whole IDR price keeps the amount style (Rp1.000, but Rp0,1234).
export const formatUnitPrice = (amount: number, currency: SupplierCurrencyDTO): string =>
    `${CURRENCY_SYMBOL[currency]}${amount.toLocaleString("id-ID", {
        minimumFractionDigits: currency === "IDR" && Number.isInteger(amount) ? 0 : 2,
        maximumFractionDigits: UNIT_PRICE_DECIMALS,
    })}`;
