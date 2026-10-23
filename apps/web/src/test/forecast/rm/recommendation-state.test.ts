import { describe, expect, it, test } from "vitest";
import { anchorPackSuggestion, formatRmQuantity, planningNeedCells, workOrderReviewState } from "@/features/forecast/rm/recommendation-state";

describe("recommendation monthly presentation state", () => {
    it("preserves fractional material quantities on screen", () => {
        expect(formatRmQuantity(0.25)).toBe("0,25");
        expect(formatRmQuantity(100.5)).toBe("100,5");
        expect(formatRmQuantity(0)).toBe("0");
        expect(formatRmQuantity(-0.25)).toBe("-0,25");
    });
    it("uses effective zero overrides, selected horizon, and cumulative net-stock coverage", () => {
        const cells = planningNeedCells([
            { month: 12, year: 2026, source_need: 90, effective_need: 0, override_need: 0, locked: false },
            { month: 1, year: 2027, source_need: 60, effective_need: 60, override_need: null, locked: true },
        ], [{ month: 12, year: 2026 }, { month: 1, year: 2027 }], 1, 50);
        expect(cells[0]).toMatchObject({ amount: 0, overridden: true, inHorizon: true, insufficient: false, locked: false });
        expect(cells[1]).toMatchObject({ amount: 60, overridden: false, inHorizon: false, insufficient: true, locked: true });
    });
    it("does not invent a zero need for a missing month", () => {
        expect(planningNeedCells([], [{ month: 1, year: 2027 }], 2, 10)[0]?.amount).toBeUndefined();
    });
    it("does not report a shortage when fractional stock exactly covers cumulative needs", () => {
        const cells = planningNeedCells([
            { month: 1, year: 2027, source_need: 0.1, effective_need: 0.1, override_need: null, locked: false },
            { month: 2, year: 2027, source_need: 0.2, effective_need: 0.2, override_need: null, locked: false },
        ], [{ month: 1, year: 2027 }, { month: 2, year: 2027 }], 2, 0.3);
        expect(cells[1]?.insufficient).toBe(false);
    });
});

describe("anchorPackSuggestion (audit #5)", () => {
    test("rounds a stock quantity up to whole packs and back to the stock unit", () => {
        // 784.74 KG at 35.714285714 KG per pack → 21.97 packs → 22 packs → 785.71 KG.
        expect(anchorPackSuggestion(784.74, 35.714285714)).toEqual({ packs: 21.97, wholePacks: 22, quantity: 785.71 });
    });

    test("is null without a positive quantity or pack size", () => {
        expect(anchorPackSuggestion(0, 35.71)).toBeNull();
        expect(anchorPackSuggestion(100, null)).toBeNull();
        expect(anchorPackSuggestion(100, undefined)).toBeNull();
    });

    test("review F1: a rounded pack quantity stays the same pack count when computed again", () => {
        // 50 KG → 2 packs = 71.43 KG; 71.43 / 35.714285714 = 2.00004 must stay 2 packs, not 3.
        const first = anchorPackSuggestion(50, 35.714285714)!;
        expect(first).toEqual({ packs: 1.4, wholePacks: 2, quantity: 71.43 });
        expect(anchorPackSuggestion(first.quantity, 35.714285714)).toEqual({ packs: 2, wholePacks: 2, quantity: 71.43 });
        // 22 packs = 785.71 also stays 22 packs.
        expect(anchorPackSuggestion(785.71, 35.714285714)?.wholePacks).toBe(22);
    });

    test("an exact multiple stays the same", () => {
        expect(anchorPackSuggestion(200, 100)).toEqual({ packs: 2, wholePacks: 2, quantity: 200 });
    });
});

describe("workOrderReviewState", () => {
    const correction = { quantity: 80, reason: "MOQ", version: 1, updated_by: "a", updated_at: null };
    test("no Work Order is none", () => {
        expect(workOrderReviewState({ work_order_status: null, recommendation_correction: null })).toBe("none");
    });
    test("a DRAFT without a correction quantity is pending", () => {
        expect(workOrderReviewState({ work_order_status: "DRAFT", recommendation_correction: null })).toBe("pending");
        expect(workOrderReviewState({ work_order_status: "DRAFT", recommendation_correction: { ...correction, quantity: null } })).toBe("pending");
        expect(workOrderReviewState({ work_order_status: "DRAFT" })).toBe("pending");
    });
    test("a DRAFT with a correction quantity, also 0, is correction", () => {
        expect(workOrderReviewState({ work_order_status: "DRAFT", recommendation_correction: correction })).toBe("correction");
        expect(workOrderReviewState({ work_order_status: "DRAFT", recommendation_correction: { ...correction, quantity: 0 } })).toBe("correction");
    });
    test("a correction without a Work Order is correction", () => {
        expect(workOrderReviewState({ work_order_status: null, recommendation_correction: correction })).toBe("correction");
        expect(workOrderReviewState({ work_order_status: null, recommendation_correction: { ...correction, quantity: null } })).toBe("none");
    });
    test("APPROVED wins over a leftover correction", () => {
        expect(workOrderReviewState({ work_order_status: "APPROVED", recommendation_correction: correction })).toBe("approved");
    });
});
