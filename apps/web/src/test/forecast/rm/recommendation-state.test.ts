import { describe, expect, it, test } from "vitest";
import { anchorPackSuggestion, formatRmQuantity, planningNeedCells } from "@/features/forecast/rm/recommendation-state";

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

    test("an exact multiple stays the same", () => {
        expect(anchorPackSuggestion(200, 100)).toEqual({ packs: 2, wholePacks: 2, quantity: 200 });
    });
});
