import { describe, expect, test } from "vitest";
import type { ResponseExchangeRateDTO } from "@erp/shared/master/exchange-rate/exchange-rate.schema";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { itemFields } from "./item-fixtures";
import { candidateLineTotal, candidatesNeedLiveRate, formatCandidateAmount, formatCandidateUnitPrice, formatRateSourceLabel, lockStatusLabel, rateForRow, summarizeCandidateTotals } from "@/features/purchase/po/candidates/candidates.totals";

const base: ResponsePurchaseRmCandidateBucketDTO = {
    ...itemFields("rm-a", "RM A", "RM-A"),
    month: 8, year: 2026, approved_qty: 120,
    work_order_id: 1, work_order_version: 1,
    work_order_released: true, work_order_status: "APPROVED", work_order_quantity: 120, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
    unit_price: 1500, currency: "IDR", min_buy: null, locked_rate: null,
};
const usdRow: ResponsePurchaseRmCandidateBucketDTO = {
    ...base, ...itemFields("rm-b", "RM B", "RM-B"), work_order_quantity: 10, unit_price: 2.5, currency: "USD", source: "IMPORT",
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
        const summary = summarizeCandidateTotals([base, { ...base, ...itemFields("rm-c", "RM C", "RM-C"), work_order_quantity: 2, unit_price: 100 }], undefined);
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
        expect(summarizeCandidateTotals([], undefined)).toEqual({ byCurrency: [], idrTotal: 0, missingRates: [], hasForeign: false, rateSources: [], needsLiveRate: false, pricedCount: 0, hiddenCount: 0 });
    });

    // `base`/`usdRow` in this file are APPROVED without a lock → "live-unlocked"; use explicit DRAFT and locked variants.
    const usdDraftRow: ResponsePurchaseRmCandidateBucketDTO = { ...usdRow, ...itemFields("rm-draft", "RM Draft", "RM-DRAFT"), work_order_status: "DRAFT" };
    const lockedUsdRow: ResponsePurchaseRmCandidateBucketDTO = {
        ...usdRow, ...itemFields("rm-locked", "RM Locked", "RM-LOCKED"), work_order_status: "APPROVED",
        locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: new Date("2026-10-09T01:00:00.000Z") },
    };

    test("rateForRow prefers the locked snapshot for APPROVED rows and the live snapshot otherwise", () => {
        expect(rateForRow(base, rates)).toBeNull();
        expect(rateForRow(lockedUsdRow, rates)).toEqual({ rate: 15000, source: "locked", fetched_at: new Date("2026-10-09T01:00:00.000Z") });
        expect(rateForRow(lockedUsdRow, undefined)).toEqual({ rate: 15000, source: "locked", fetched_at: new Date("2026-10-09T01:00:00.000Z") });
        expect(rateForRow(usdDraftRow, rates)).toEqual({ rate: 16000, source: "live", fetched_at: rates.fetched_at });
        expect(rateForRow(usdDraftRow, undefined)).toBeNull();
        expect(rateForRow(usdRow, rates)).toEqual({ rate: 16000, source: "live-unlocked", fetched_at: rates.fetched_at });
        expect(formatRateSourceLabel({ rate: 16000, source: "live-unlocked", fetched_at: new Date("2026-10-11T00:00:00.000Z") })).toBe("kurs live (belum terkunci) 11/10/2026");
        expect(formatRateSourceLabel({ rate: 1, source: "locked", fetched_at: new Date("2026-10-09T01:00:00.000Z") })).toBe("kurs terkunci 9/10/2026");
        expect(candidatesNeedLiveRate([base, lockedUsdRow])).toBe(false);
        expect(candidatesNeedLiveRate([base, usdDraftRow])).toBe(true);
        expect(candidatesNeedLiveRate([usdRow])).toBe(true);
    });

    test("a stale live snapshot is flagged; a locked rate never is", () => {
        const staleRates = { ...rates, stale: true };
        expect(rateForRow(usdDraftRow, staleRates)).toEqual({ rate: 16000, source: "live", fetched_at: rates.fetched_at, stale: true });
        expect(rateForRow(lockedUsdRow, staleRates)).toEqual({ rate: 15000, source: "locked", fetched_at: new Date("2026-10-09T01:00:00.000Z") });
        expect(formatRateSourceLabel({ rate: 16000, source: "live", fetched_at: new Date("2026-10-11T00:00:00.000Z"), stale: true })).toBe("kurs live 11/10/2026 (stale)");
        expect(formatRateSourceLabel({ rate: 16000, source: "live-unlocked", fetched_at: new Date("2026-10-11T00:00:00.000Z"), stale: true })).toBe("kurs live (belum terkunci) 11/10/2026 (stale)");
    });

    test("lock status is labelled independently of whether a rate number is available", () => {
        expect(lockStatusLabel(lockedUsdRow)).toBe("kurs terkunci 9/10/2026");
        expect(lockStatusLabel(usdRow)).toBe("belum terkunci");
        expect(lockStatusLabel(usdDraftRow)).toBeNull();
        expect(lockStatusLabel(base)).toBeNull(); // IDR never needs a lock
    });

    test("summary converts each row with its own rate and lists the sources used", () => {
        const summary = summarizeCandidateTotals([base, usdDraftRow, lockedUsdRow], rates);
        expect(summary.byCurrency).toEqual([{ currency: "IDR", amount: 180_000 }, { currency: "USD", amount: 50 }]);
        expect(summary.idrTotal).toBe(180_000 + 25 * 16000 + 25 * 15000);
        expect(summary.rateSources).toEqual([
            { currency: "USD", rate: 16000, source: "live", fetched_at: rates.fetched_at },
            { currency: "USD", rate: 15000, source: "locked", fetched_at: new Date("2026-10-09T01:00:00.000Z") },
        ]);
        expect(summary.needsLiveRate).toBe(true);
    });

    test("summary needs no live rate when every foreign row is locked", () => {
        const summary = summarizeCandidateTotals([base, lockedUsdRow], undefined);
        expect(summary.idrTotal).toBe(180_000 + 25 * 15000);
        expect(summary.missingRates).toEqual([]);
        expect(summary.needsLiveRate).toBe(false);
    });

    // ARC item (contract a02e874df5): a token without the PO read key gets null price fields. Null means hidden, never 0.
    describe("hidden price (null unit_price and currency)", () => {
        const hiddenRow: ResponsePurchaseRmCandidateBucketDTO = {
            ...base, ...itemFields("rm-h", "RM Hidden", "RM-H"), unit_price: null, currency: null, locked_rate: null,
        };

        test("line total is null, not 0", () => {
            expect(candidateLineTotal(hiddenRow)).toBeNull();
        });

        test("rate helpers ignore a row without a currency", () => {
            expect(rateForRow(hiddenRow, rates)).toBeNull();
            expect(lockStatusLabel(hiddenRow)).toBeNull();
            expect(candidatesNeedLiveRate([hiddenRow])).toBe(false);
        });

        test("summary skips the hidden row: no bucket, no missing rate, no live rate need", () => {
            expect(summarizeCandidateTotals([hiddenRow], undefined)).toEqual({
                byCurrency: [], idrTotal: 0, missingRates: [], hasForeign: false, rateSources: [], needsLiveRate: false, pricedCount: 0, hiddenCount: 1,
            });
        });

        test("D4: the summary counts the candidates in the total and the candidates it leaves out", () => {
            expect(summarizeCandidateTotals([base, hiddenRow, usdRow, hiddenRow], rates)).toMatchObject({ pricedCount: 2, hiddenCount: 2 });
            expect(summarizeCandidateTotals([base, usdRow], rates)).toMatchObject({ pricedCount: 2, hiddenCount: 0 });
        });

        test("summary keeps the totals of the priced rows when a hidden row sits among them", () => {
            const summary = summarizeCandidateTotals([base, hiddenRow, usdRow], rates);
            expect(summary.byCurrency).toEqual([{ currency: "IDR", amount: 180_000 }, { currency: "USD", amount: 25 }]);
            expect(summary.idrTotal).toBe(180_000 + 25 * 16000);
            expect(summary.missingRates).toEqual([]);
        });
    });
});
