import type { SupplierCurrencyDTO } from "@erp/shared";
import { CURRENCY_SYMBOL, formatCurrencyAmount } from "@/lib/utils";
import type { ResponseExchangeRateDTO } from "@erp/shared/master/exchange-rate/exchange-rate.schema";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";

export type CandidateTotalsSummary = {
    /** One bucket per currency, IDR first, then in order of first appearance. */
    byCurrency: Array<{ currency: SupplierCurrencyDTO; amount: number }>;
    /** Sum in IDR via the rate snapshot; null when any foreign currency has no usable rate. */
    idrTotal: number | null;
    missingRates: SupplierCurrencyDTO[];
    hasForeign: boolean;
};

/**
 * Amount with its currency code for non-IDR values. CNY and JPY share the `¥`
 * symbol in `formatCurrencyAmount`, so the symbol alone cannot identify them.
 */
export const formatCandidateAmount = (amount: number, currency: SupplierCurrencyDTO): string =>
    currency === "IDR" ? formatCurrencyAmount(amount, currency) : `${formatCurrencyAmount(amount, currency)} ${currency}`;

/**
 * Unit price keeps up to 4 decimals: tiny per-ML/per-gram prices (Rp0,09)
 * would otherwise round to "Rp0" while the line estimate is non-zero.
 */
export const formatCandidateUnitPrice = (amount: number, currency: SupplierCurrencyDTO): string => {
    const value = `${CURRENCY_SYMBOL[currency]}${amount.toLocaleString("id-ID", { minimumFractionDigits: currency === "IDR" ? 0 : 2, maximumFractionDigits: 4 })}`;
    return currency === "IDR" ? value : `${value} ${currency}`;
};

/** Estimated line value: Work Order quantity × preferred supplier unit price (original currency). */
export const candidateLineTotal = (row: ResponsePurchaseRmCandidateBucketDTO): number =>
    row.work_order_quantity * row.unit_price;

/** Positive-finite IDR rate for a foreign currency from the snapshot; null for IDR or when unusable. */
export const resolveRate = (snapshot: ResponseExchangeRateDTO | undefined, currency: SupplierCurrencyDTO): number | null => {
    if (snapshot == null || currency === "IDR") return null;
    const rate = snapshot.rates[currency];
    return rate != null && Number.isFinite(rate) && rate > 0 ? rate : null;
};

export function summarizeCandidateTotals(
    rows: ResponsePurchaseRmCandidateBucketDTO[],
    rateSnapshot: ResponseExchangeRateDTO | undefined,
): CandidateTotalsSummary {
    const amounts = new Map<SupplierCurrencyDTO, number>();
    for (const row of rows) {
        amounts.set(row.currency, (amounts.get(row.currency) ?? 0) + candidateLineTotal(row));
    }
    const byCurrency = [...amounts.entries()]
        .map(([currency, amount]) => ({ currency, amount }))
        .sort((a, b) => (a.currency === "IDR" ? -1 : b.currency === "IDR" ? 1 : 0));

    const missingRates: SupplierCurrencyDTO[] = [];
    let idrTotal = 0;
    for (const { currency, amount } of byCurrency) {
        if (currency === "IDR") { idrTotal += amount; continue; }
        const rate = resolveRate(rateSnapshot, currency);
        if (rate === null) missingRates.push(currency);
        else idrTotal += amount * rate;
    }

    return {
        byCurrency,
        idrTotal: missingRates.length > 0 ? null : idrTotal,
        missingRates,
        hasForeign: byCurrency.some((bucket) => bucket.currency !== "IDR"),
    };
}
