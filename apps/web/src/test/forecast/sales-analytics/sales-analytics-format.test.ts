import { describe, expect, it } from "vitest";
import {
    formatMomPercent,
    formatMonthLong,
    formatMonthShort,
    formatProductSize,
    formatSummaryMom,
    resolvePeriodChange,
} from "@/features/forecast/sales-analytics/sales-analytics-format";

describe("formatMomPercent", () => {
    it("shows a dash for a null percentage (BR7: previous month is 0)", () => {
        expect(formatMomPercent(null)).toBe("—");
    });

    it("writes the sign and one decimal with a decimal comma", () => {
        expect(formatMomPercent(3.3)).toBe("+3,3%");
        expect(formatMomPercent(200)).toBe("+200,0%");
        expect(formatMomPercent(-12.5)).toBe("-12,5%");
        expect(formatMomPercent(0)).toBe("0,0%");
    });
});

describe("period labels", () => {
    it("writes the short label of a column header", () => {
        expect(formatMonthShort({ year: 2026, month: 5 })).toBe("Mei 26");
        expect(formatMonthShort({ year: 2027, month: 8 })).toBe("Agu 27");
    });

    it("writes the long label of a total card", () => {
        expect(formatMonthLong({ year: 2026, month: 5 })).toBe("Mei 2026");
        expect(formatMonthLong({ year: 2026, month: 12 })).toBe("Desember 2026");
    });
});

describe("formatProductSize", () => {
    it("joins the size and the unit", () => {
        expect(formatProductSize(100, "ML")).toBe("100 ML");
    });

    it("shows the size alone when the unit is null", () => {
        expect(formatProductSize(30, null)).toBe("30");
    });

    it("shows a dash when the size is null", () => {
        expect(formatProductSize(null, "ML")).toBe("—");
        expect(formatProductSize(null, null)).toBe("—");
    });
});

describe("formatSummaryMom", () => {
    it("writes the trend, the absolute difference, and the percentage", () => {
        expect(formatSummaryMom({ difference: 400, percentage: 3.3, trend: "UP" })).toBe("Naik 400 qty (+3,3%)");
        expect(formatSummaryMom({ difference: -1200, percentage: -8, trend: "DOWN" })).toBe("Turun 1.200 qty (-8,0%)");
    });

    it("writes Stabil for no change", () => {
        expect(formatSummaryMom({ difference: 0, percentage: 0, trend: "STABLE" })).toBe("Stabil");
    });

    it("explains the dash when the previous month is 0", () => {
        expect(formatSummaryMom({ difference: 400, percentage: null, trend: "UP" })).toBe("Naik 400 qty · MoM — (basis 0)");
    });
});

describe("resolvePeriodChange", () => {
    const start = { year: 2026, month: 1 };
    const end = { year: 2026, month: 6 };

    it("keeps the other side when the new side stays in order and inside 24 months", () => {
        expect(resolvePeriodChange("start", { year: 2026, month: 3 }, start, end)).toEqual({ start: { year: 2026, month: 3 }, end });
        expect(resolvePeriodChange("end", { year: 2026, month: 9 }, start, end)).toEqual({ start, end: { year: 2026, month: 9 } });
    });

    it("moves the end to the new start when the start passes the end", () => {
        expect(resolvePeriodChange("start", { year: 2026, month: 8 }, start, end)).toEqual({
            start: { year: 2026, month: 8 },
            end: { year: 2026, month: 8 },
        });
    });

    it("moves the start to the new end when the end comes before the start", () => {
        expect(resolvePeriodChange("end", { year: 2025, month: 11 }, start, end)).toEqual({
            start: { year: 2025, month: 11 },
            end: { year: 2025, month: 11 },
        });
    });

    it("keeps a span of exactly 24 months and resets a span of 25 months (BR5, AC6)", () => {
        // 2024-07 to 2026-06 is 24 months inclusive; 2024-06 to 2026-06 is 25.
        expect(resolvePeriodChange("start", { year: 2024, month: 7 }, start, end)).toEqual({ start: { year: 2024, month: 7 }, end });
        expect(resolvePeriodChange("start", { year: 2024, month: 6 }, start, end)).toEqual({
            start: { year: 2024, month: 6 },
            end: { year: 2024, month: 6 },
        });
    });

    it("moves the other side when the range would pass 24 months", () => {
        expect(resolvePeriodChange("start", { year: 2024, month: 1 }, start, end)).toEqual({
            start: { year: 2024, month: 1 },
            end: { year: 2024, month: 1 },
        });
        expect(resolvePeriodChange("end", { year: 2028, month: 6 }, start, end)).toEqual({
            start: { year: 2028, month: 6 },
            end: { year: 2028, month: 6 },
        });
    });

    it("sets both sides to the picked month when the other side is unknown", () => {
        expect(resolvePeriodChange("start", start, undefined, undefined)).toEqual({ start, end: start });
    });
});
