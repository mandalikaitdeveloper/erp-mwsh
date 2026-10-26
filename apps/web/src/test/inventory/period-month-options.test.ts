import { describe, expect, it, vi, afterEach } from "vitest";
import {
    last7MonthOptions,
    formatPeriodMonthLabel,
    MONTH_NAMES,
} from "@/shared/period-month-options";

describe("period-month-options", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("builds 7 options descending with Asia/Jakarta business month when clock is 2026-10-31T17:30:00Z", () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-10-31T17:30:00Z"));

        const options = last7MonthOptions();

        expect(options).toHaveLength(7);
        expect(options[0]?.value).toBe("2026-11");
        expect(options[0]?.label).toBe("Nov 2026");

        expect(options.map((o) => o.value)).toEqual([
            "2026-11",
            "2026-10",
            "2026-09",
            "2026-08",
            "2026-07",
            "2026-06",
            "2026-05",
        ]);
        expect(options.map((o) => o.label)).toEqual([
            "Nov 2026",
            "Okt 2026",
            "Sep 2026",
            "Agu 2026",
            "Jul 2026",
            "Jun 2026",
            "Mei 2026",
        ]);
    });

    it("formats period month string into Indonesian short month label", () => {
        expect(formatPeriodMonthLabel("2026-01")).toBe("Jan 2026");
        expect(formatPeriodMonthLabel("2026-06")).toBe("Jun 2026");
        expect(formatPeriodMonthLabel("2026-07")).toBe("Jul 2026");
        expect(formatPeriodMonthLabel("2026-08")).toBe("Agu 2026");
        expect(formatPeriodMonthLabel("2026-10")).toBe("Okt 2026");
        expect(formatPeriodMonthLabel("2026-11")).toBe("Nov 2026");
        expect(formatPeriodMonthLabel("2026-12")).toBe("Des 2026");
    });

    it("exports Indonesian short month names array", () => {
        expect(MONTH_NAMES).toEqual([
            "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
            "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
        ]);
    });
});
