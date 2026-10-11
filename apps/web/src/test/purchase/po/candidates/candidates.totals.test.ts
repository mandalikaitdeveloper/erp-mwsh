import { describe, expect, test } from "vitest";
import type { ResponseExchangeRateDTO } from "@erp/shared/master/exchange-rate/exchange-rate.schema";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { candidateLineTotal, formatCandidateAmount, formatCandidateUnitPrice, summarizeCandidateTotals } from "@/features/purchase/po/candidates/candidates.totals";

const base: ResponsePurchaseRmCandidateBucketDTO = {
    rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
    month: 8, year: 2026, approved_qty: 120,
    work_order_id: 1, work_order_version: 1,
    work_order_status: "APPROVED", work_order_quantity: 120, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
    unit_price: 1500, currency: "IDR", min_buy: null, locked_rate: null,
};
const usdRow: ResponsePurchaseRmCandidateBucketDTO = {
    ...base, rm_slug: "rm-b", rm_name: "RM B", work_order_quantity: 10, unit_price: 2.5, currency: "USD", source: "IMPORT",
};
const rates: ResponseExchangeRateDTO = {
    id: "9b0f6c2e-1f6a-4c3e-9f0e-2b5f4a7d8c11", base: "IDR",
    rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 },
    fetched_at: new Date("2026-08-31T00:00:00.000Z"), stale: false,
};

describe("candidate totals", () => {
    test("line total multiplies Work Order quantity by preferred supplier price", () => {
        expect(candidateLineTotal(base)).toBe(180_000);
        expect(candidateLineTotal({ ...base, correction: { quantity: 999, reason: null, version: 1, updated_by: null, updated_at: null } })).toBe(180_000);
    });

    test("IDR-only rows sum into one IDR bucket without needing a rate", () => {
        const summary = summarizeCandidateTotals([base, { ...base, rm_slug: "rm-c", work_order_quantity: 2, unit_price: 100 }], undefined);
        expect(summary.byCurrency).toEqual([{ currency: "IDR", amount: 180_200 }]);
        expect(summary.hasForeign).toBe(false);
        expect(summary.missingRates).toEqual([]);
        expect(summary.idrTotal).toBe(180_200);
    });

    test("mixed currencies keep per-currency buckets and convert to IDR with the rate snapshot", () => {
        const summary = summarizeCandidateTotals([base, usdRow], rates);
        expect(summary.byCurrency).toEqual([
            { currency: "IDR", amount: 180_000 },
            { currency: "USD", amount: 25 },
        ]);
        expect(summary.hasForeign).toBe(true);
        expect(summary.missingRates).toEqual([]);
        expect(summary.idrTotal).toBe(180_000 + 25 * 16000);
    });

    test("missing or invalid rate leaves the IDR total unknown and names the currency", () => {
        expect(summarizeCandidateTotals([base, usdRow], undefined)).toMatchObject({ idrTotal: null, missingRates: ["USD"] });
        const zeroUsd = { ...rates, rates: { ...rates.rates, USD: 0 } };
        expect(summarizeCandidateTotals([base, usdRow], zeroUsd)).toMatchObject({ idrTotal: null, missingRates: ["USD"] });
    });

    test("non-IDR amounts carry the currency code so CNY and JPY are distinguishable", () => {
        expect(formatCandidateAmount(180_000, "IDR")).toBe("Rp180.000");
        expect(formatCandidateAmount(25, "USD")).toBe("$25,00 USD");
        expect(formatCandidateAmount(100, "CNY")).toBe("¥100,00 CNY");
        expect(formatCandidateAmount(200, "JPY")).toBe("¥200,00 JPY");
    });

    test("unit price keeps sub-rupiah decimals instead of rounding to Rp0", () => {
        expect(formatCandidateUnitPrice(0.09, "IDR")).toBe("Rp0,09");
        expect(formatCandidateUnitPrice(1500, "IDR")).toBe("Rp1.500");
        expect(formatCandidateUnitPrice(0.0025, "USD")).toBe("$0,0025 USD");
        expect(candidateLineTotal({ ...base, work_order_quantity: 150_000, unit_price: 0.09 })).toBeCloseTo(13_500);
    });

    test("empty list yields no buckets and a zero IDR total", () => {
        expect(summarizeCandidateTotals([], undefined)).toEqual({ byCurrency: [], idrTotal: 0, missingRates: [], hasForeign: false });
    });
});
