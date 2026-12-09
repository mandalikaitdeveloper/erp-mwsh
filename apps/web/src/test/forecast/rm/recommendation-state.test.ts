import { describe, expect, it, test } from "vitest";
import { formatRmQuantity, planningNeedCells, recommendationPrintColumns, workOrderReviewState } from "@/features/forecast/rm/recommendation-state";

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

// BR12 (S3b-1): the anchor group feature is removed, so `anchorPackSuggestion` and its tests go (L234).
test("recommendation-state no longer exports the anchor pack helper (BR12)", async () => {
    const state = await import("@/features/forecast/rm/recommendation-state");
    expect("anchorPackSuggestion" in state).toBe(false);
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

describe("recommendationPrintColumns", () => {
    it("keeps sku and name, drops the correction, and moves current_stock after net_stock", () => {
        expect(recommendationPrintColumns(["sku", "name", "current_stock", "recommendation_correction", "net_stock", "recommendation"]))
            .toEqual(["sku", "name", "net_stock", "current_stock", "recommendation"]);
    });
    it("appends current_stock when net_stock is absent", () => {
        expect(recommendationPrintColumns(["sku", "name"])).toEqual(["sku", "name", "current_stock"]);
    });
});
