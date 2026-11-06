import { describe, expect, it } from "vitest";
import { mergeMonths } from "@/features/prodev/prodev.months";

describe("mergeMonths", () => {
    it("joins the months of several members once each, oldest first", () => {
        const merged = mergeMonths([
            [{ year: 2026, month: 12 }, { year: 2027, month: 1 }],
            [{ year: 2026, month: 11 }, { year: 2026, month: 12 }],
            [],
        ]);

        expect(merged).toEqual([
            { year: 2026, month: 11 },
            { year: 2026, month: 12 },
            { year: 2027, month: 1 },
        ]);
    });

    it("returns an empty list when no member has a month", () => {
        expect(mergeMonths([[], []])).toEqual([]);
        expect(mergeMonths([])).toEqual([]);
    });

    it("drops the extra fields of a month", () => {
        expect(mergeMonths([[{ year: 2027, month: 2, qty: 5 }]])).toEqual([{ year: 2027, month: 2 }]);
    });
});
