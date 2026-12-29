import { describe, expect, it } from "vitest";
import { calculateAmendTotals, calculateSplitTotals, currencyDecimals, parseAmountInput, rebalanceAmendTerms, rescaleAmendTerms, splitFixedCharge, summarizeAmendTerms, termsTotalError, round2 } from "@/features/purchase/po/po-amend-calc";

describe("calculateAmendTotals", () => {
    it("mirrors server rounding: subtotal once, each charge, IDR per part", () => {
        const totals = calculateAmendTotals(
            [{ effectiveQty: 10, unitPrice: 1200 }, { effectiveQty: 5, unitPrice: 2000 }],
            [{ charge_type: "PERCENT", percent_value: 10, billed_by: "SUPPLIER" }, { charge_type: "FIXED", fixed_amount: 500, billed_by: "SUPPLIER" }],
            1,
        );
        expect(totals).toMatchObject({ subtotal: 22000, chargeTotal: 2700, total: 24700, totalIdr: 24700 });
    });

    it("splits supplier payable and third party", () => {
        const totals = calculateAmendTotals([{ effectiveQty: 10, unitPrice: 1000 }], [
            { charge_type: "PERCENT", percent_value: 10, billed_by: "SUPPLIER" }, { charge_type: "FIXED", fixed_amount: 500, billed_by: "THIRD_PARTY" },
        ], 1);
        expect(totals).toMatchObject({ subtotal: 10000, chargeTotal: 1500, supplierPayable: 11000, thirdParty: 500, total: 11500, supplierPayableIdr: 11000 });
    });

    // AC15: the amend drawer preview equals the server totals of AC1–AC4.
    it("AC1: a discount lowers the total and the supplier payable; chargeTotal holds the other charges only", () => {
        const totals = calculateAmendTotals([{ effectiveQty: 100, unitPrice: 10_000 }], [{ charge_type: "FIXED", fixed_amount: 100_000, billed_by: "SUPPLIER", treatment: "DISCOUNT" }], 1);
        expect(totals).toMatchObject({ subtotal: 1_000_000, discount: 100_000, netGoods: 900_000, chargeTotal: 0, total: 900_000, supplierPayable: 900_000, discountExceedsSubtotal: false });
    });
    it("AC2: a percent VAT uses net goods", () => {
        const totals = calculateAmendTotals([{ effectiveQty: 100, unitPrice: 10_000 }], [
            { charge_type: "FIXED", fixed_amount: 100_000, billed_by: "SUPPLIER", treatment: "DISCOUNT" },
            { charge_type: "PERCENT", percent_value: 11, billed_by: "SUPPLIER", treatment: "INPUT_VAT" },
        ], 1);
        expect(totals).toMatchObject({ chargeTotal: 99_000, total: 999_000, supplierPayable: 999_000 });
    });
    it("AC3: a PERCENT discount takes the subtotal as its base", () => {
        const totals = calculateAmendTotals([{ effectiveQty: 100, unitPrice: 10_000 }], [{ charge_type: "PERCENT", percent_value: 10, billed_by: "SUPPLIER", treatment: "DISCOUNT" }], 1);
        expect(totals).toMatchObject({ discount: 100_000, total: 900_000 });
    });
    it("AC4: a third-party charge stays out of the supplier payable", () => {
        const totals = calculateAmendTotals([{ effectiveQty: 100, unitPrice: 10_000 }], [
            { charge_type: "FIXED", fixed_amount: 100_000, billed_by: "SUPPLIER", treatment: "DISCOUNT" },
            { charge_type: "FIXED", fixed_amount: 50_000, billed_by: "THIRD_PARTY", treatment: "LANDED_COST" },
        ], 1);
        expect(totals).toMatchObject({ total: 950_000, supplierPayable: 900_000, thirdParty: 50_000, chargeTotal: 50_000 });
    });
    it("AC22: IDR discounts are capped to the subtotal IDR that is left", () => {
        const discount = { charge_type: "FIXED" as const, fixed_amount: 0.01, billed_by: "SUPPLIER" as const, treatment: "DISCOUNT" as const };
        expect(calculateAmendTotals([{ effectiveQty: 3, unitPrice: 0.01 }], [discount, discount, discount], 2.5))
            .toMatchObject({ discountIdr: 0.08, totalIdr: 0, supplierPayableIdr: 0 });
    });
    it("flags a discount above the subtotal", () => {
        expect(calculateAmendTotals([{ effectiveQty: 1, unitPrice: 100 }], [{ charge_type: "FIXED", fixed_amount: 150, treatment: "DISCOUNT" }], 1).discountExceedsSubtotal).toBe(true);
    });

    it("converts with the rate", () => {
        expect(calculateAmendTotals([{ effectiveQty: 10, unitPrice: 0.07 }, { effectiveQty: 5, unitPrice: 0.13 }], [], 16000))
            .toMatchObject({ subtotal: 1.35, chargeTotal: 0, total: 1.35, totalIdr: 21600 });
    });
});

describe("rebalanceAmendTerms", () => {
    const paid = { slug: "p1", amount: 500, due_date: "2026-10-20", locked: true };
    it("puts the remainder on the last unlocked term", () => {
        expect(rebalanceAmendTerms([paid, { slug: "u1", amount: 1000, due_date: "2026-11-15", locked: false }], 1560, "2026-12-01"))
            .toEqual([paid, { slug: "u1", amount: 1060, due_date: "2026-11-15", locked: false }]);
    });
    it("appends an unlocked term when every term is paid and the total grew", () => {
        expect(rebalanceAmendTerms([paid], 800, "2026-12-01"))
            .toEqual([paid, { amount: 300, due_date: "2026-12-01", locked: false }]);
    });
    it("leaves an empty term list alone", () => {
        expect(rebalanceAmendTerms([], 800, "2026-12-01")).toEqual([]);
    });
});

describe("summarizeAmendTerms", () => {
    it("derives percentages and flags no error", () => {
        expect(summarizeAmendTerms([{ amount: 500, locked: true }, { amount: 600, locked: false }, { amount: 460, locked: false }], 1560))
            .toEqual({ paidTotal: 500, percentages: [32.05, 38.46, 29.49], error: null });
    });
    it("flags total below paid", () => {
        expect(summarizeAmendTerms([{ amount: 500, locked: true }], 400).error).toBe("Tagihan supplier baru lebih kecil dari nominal yang sudah dibayar.");
    });
    it("flags a non-positive remainder", () => {
        expect(summarizeAmendTerms([{ amount: 1000, locked: false }, { amount: 0, locked: false }], 1000).error).toBe("Termin terakhir yang belum dibayar harus lebih dari 0.");
    });
});

describe("summarizeAmendTerms unlocked terms at 0 or below (FQ01)", () => {
    it("flags an earlier unlocked term at 0 even when the last term is positive", () => {
        expect(summarizeAmendTerms([{ amount: 0, locked: false }, { amount: 1000, locked: false }], 1000).error).toBe("Nominal termin yang belum dibayar harus lebih dari 0.");
    });
    it("flags an earlier unlocked term below 0 after a locked term", () => {
        expect(summarizeAmendTerms([{ amount: 400, locked: true }, { amount: -50, locked: false }, { amount: 650, locked: false }], 1000).error).toBe("Nominal termin yang belum dibayar harus lebih dari 0.");
    });
    it("keeps the last-term message when the last unlocked term is the one at 0", () => {
        expect(summarizeAmendTerms([{ amount: 500, locked: false }, { amount: 0, locked: false }], 500).error).toBe("Termin terakhir yang belum dibayar harus lebih dari 0.");
    });
});

describe("round2", () => {
    it("rounds half up", () => { expect(round2(1.005)).toBe(1.01); expect(round2(2.675)).toBe(2.68); });
});

describe("rescaleAmendTerms", () => {
    it("keeps each term's share of the old total and lets the last term absorb rounding", () => {
        expect(rescaleAmendTerms([
            { slug: "a", amount: 11000000, due_date: "2026-11-01", locked: false },
            { slug: "b", amount: 11000000, due_date: "2026-12-01", locked: false },
        ], 22000000, 1.35)).toEqual([
            { slug: "a", amount: 0.68, due_date: "2026-11-01", locked: false },
            { slug: "b", amount: 0.67, due_date: "2026-12-01", locked: false },
        ]);
    });
    it("splits evenly when the old total is zero", () => {
        expect(rescaleAmendTerms([
            { amount: 0, due_date: "2026-11-01", locked: false },
            { amount: 0, due_date: "2026-12-01", locked: false },
        ], 0, 10).map((t) => t.amount)).toEqual([5, 5]);
    });
});

describe("parseAmountInput", () => {
    it("accepts a dot or an id-ID comma decimal separator", () => {
        expect(parseAmountInput("1500.5")).toBe(1500.5);
        expect(parseAmountInput("1500,5")).toBe(1500.5);
        expect(parseAmountInput(" 12 ")).toBe(12);
    });
    it("returns NaN for empty or malformed input", () => {
        expect(parseAmountInput("")).toBeNaN();
        expect(parseAmountInput("1.2.3")).toBeNaN();
        expect(parseAmountInput("abc")).toBeNaN();
    });
});

describe("summarizeAmendTerms invalid amounts", () => {
    it("flags a non-finite term amount", () => {
        expect(summarizeAmendTerms([{ amount: Number.NaN, locked: false }, { amount: 100, locked: false }], 100).error).toBe("Nominal termin tidak valid");
    });
});

// BR24, BR28, AC38: the client hint of the split. The server computes the real values at the approve.
describe("splitFixedCharge", () => {
    it("keeps the charge on PO A, moves it to PO B, or divides it by the goods value (AC38)", () => {
        expect(splitFixedCharge(500_000, "KEEP_ON_A", 6_000_000, 4_000_000, 0)).toEqual({ a: 500_000, b: 0 });
        expect(splitFixedCharge(500_000, "MOVE_TO_B", 6_000_000, 4_000_000, 0)).toEqual({ a: 0, b: 500_000 });
        expect(splitFixedCharge(500_000, "DIVIDE", 6_000_000, 4_000_000, 0)).toEqual({ a: 300_000, b: 200_000 });
    });
    it("rounds the share of PO B to the currency decimals and leaves the rest on PO A", () => {
        expect(splitFixedCharge(100, "DIVIDE", 2, 1, 0)).toEqual({ a: 67, b: 33 });
        expect(splitFixedCharge(100, "DIVIDE", 2, 1, 2)).toEqual({ a: 66.67, b: 33.33 });
    });
    it("moves nothing when there is no goods value", () => {
        expect(splitFixedCharge(500, "DIVIDE", 0, 0, 0)).toEqual({ a: 500, b: 0 });
    });
});

describe("currencyDecimals", () => {
    it("keeps IDR whole and gives a foreign currency two decimals", () => {
        expect(currencyDecimals("IDR")).toBe(0);
        expect(currencyDecimals("USD")).toBe(2);
    });
});

describe("calculateSplitTotals", () => {
    const fixed = { slug: "poc-1", charge_type: "FIXED" as const, fixed_amount: 500_000, billed_by: "SUPPLIER" as const };
    const percent = { slug: "poc-2", charge_type: "PERCENT" as const, percent_value: 10, billed_by: "SUPPLIER" as const };
    const lines = [{ effectiveQty: 10_000, unitPrice: 1000, splitQty: 4000 }];

    it("gives each PO its goods value and its share of the FIXED charge (AC38)", () => {
        const result = calculateSplitTotals({ lines, charges: [fixed], modes: { "poc-1": "DIVIDE" }, rate: 1, currency: "IDR" });
        expect(result.chargeShares).toEqual([{ slug: "poc-1", a: 300_000, b: 200_000 }]);
        expect(result.a.supplierPayable).toBe(6_300_000);
        expect(result.b.supplierPayable).toBe(4_200_000);
    });
    it("applies a percent charge to the value of each PO", () => {
        const result = calculateSplitTotals({ lines, charges: [percent], modes: {}, rate: 1, currency: "IDR" });
        expect(result.a.supplierPayable).toBe(6_600_000);
        expect(result.b.supplierPayable).toBe(4_400_000);
        expect(result.chargeShares).toEqual([]);
    });
    it("moves a FIXED charge to PO B and keeps the default on PO A", () => {
        expect(calculateSplitTotals({ lines, charges: [fixed], modes: { "poc-1": "MOVE_TO_B" }, rate: 1, currency: "IDR" }).a.supplierPayable).toBe(6_000_000);
        const kept = calculateSplitTotals({ lines, charges: [fixed], modes: {}, rate: 1, currency: "IDR" });
        expect(kept.a.supplierPayable).toBe(6_500_000);
        expect(kept.b.supplierPayable).toBe(4_000_000);
    });
    it("treats an empty or invalid quantity text as nothing moved", () => {
        const result = calculateSplitTotals({ lines: [{ effectiveQty: 10, unitPrice: 100, splitQty: 0 }], charges: [], modes: {}, rate: 1, currency: "IDR" });
        expect(result.goodsB).toBe(0);
        expect(result.goodsA).toBe(1000);
    });
});

describe("termsTotalError (BB50)", () => {
    it("is null when the terms add up to the PO B payable after the server rounding", () => {
        expect(termsTotalError([{ amount: 3_800_000 }, { amount: 1_200_000.004 }], 5_000_000)).toBeNull();
    });
    it("names the rule when the totals differ", () => {
        expect(termsTotalError([{ amount: 4_000_000 }], 5_000_000)).toBe("Total termin harus sama dengan nilai PO B");
    });
});
