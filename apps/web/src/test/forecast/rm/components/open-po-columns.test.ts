import { describe, expect, test } from "vitest";
import { deriveOpenPoPeriods } from "@/features/forecast/rm/components/open-po-columns";

const anchor = { month: 9, year: 2026 };

describe("deriveOpenPoPeriods", () => {
    test("always renders the horizon columns even when every row is empty", () => {
        expect(deriveOpenPoPeriods([], anchor, 3)).toEqual([
            { month: 9, year: 2026 }, { month: 10, year: 2026 }, { month: 11, year: 2026 },
        ]);
    });
    test("prepends historical months found on the active page, sorted ascending and deduplicated", () => {
        expect(deriveOpenPoPeriods(
            [[{ month: 7, year: 2026, quantity: 10 }, { month: 12, year: 2025, quantity: 5 }], [{ month: 7, year: 2026, quantity: 20 }]],
            anchor,
            2,
        )).toEqual([
            { month: 12, year: 2025 }, { month: 7, year: 2026 }, { month: 9, year: 2026 }, { month: 10, year: 2026 },
        ]);
    });
    test("never duplicates a month that is already in the horizon", () => {
        expect(deriveOpenPoPeriods([[{ month: 10, year: 2026, quantity: 30 }]], anchor, 3)).toEqual([
            { month: 9, year: 2026 }, { month: 10, year: 2026 }, { month: 11, year: 2026 },
        ]);
    });
    test("rolls the horizon over a year boundary", () => {
        expect(deriveOpenPoPeriods([], { month: 11, year: 2026 }, 3)).toEqual([
            { month: 11, year: 2026 }, { month: 12, year: 2026 }, { month: 1, year: 2027 },
        ]);
    });
});
