import { describe, expect, it } from "vitest";
import {
    formatLaunchPeriod,
    formatPlanRange,
    parseDetailTab,
    PRODEV_DETAIL_TABS,
    PRODEV_STATUS_LABELS,
} from "@/features/prodev/prodev.labels";

describe("prodev labels", () => {
    it("formats the launch period as a short Indonesian month and the year", () => {
        expect(formatLaunchPeriod(1, 2027)).toBe("Jan 2027");
        expect(formatLaunchPeriod(2, 2027)).toBe("Feb 2027");
        expect(formatLaunchPeriod(8, 2026)).toBe("Agu 2026");
        expect(formatLaunchPeriod(12, 2026)).toBe("Des 2026");
    });

    it("formats the plan range from the launch month through the last horizon month", () => {
        expect(formatPlanRange(2, 2027, 3)).toBe("Feb 2027 – Apr 2027");
        expect(formatPlanRange(11, 2026, 4)).toBe("Nov 2026 – Feb 2027");
        expect(formatPlanRange(12, 2026, 12)).toBe("Des 2026 – Nov 2027");
        expect(formatPlanRange(2, 2027, 1)).toBe("Feb 2027");
    });

    it("reads the detail tab from the URL and falls back to Ringkasan", () => {
        expect(parseDetailTab("bom")).toBe("bom");
        expect(parseDetailTab("forecast")).toBe("forecast");
        expect(parseDetailTab("rekomendasi")).toBe("rekomendasi");
        expect(parseDetailTab("nope")).toBe("ringkasan");
        expect(parseDetailTab(undefined)).toBe("ringkasan");
        expect(PRODEV_DETAIL_TABS.map((tab) => tab.label)).toEqual([
            "Ringkasan",
            "Penjualan",
            "BOM",
            "Forecast FG",
            "Rekomendasi Material",
        ]);
    });

    it("labels both statuses in Indonesian", () => {
        expect(PRODEV_STATUS_LABELS.OPEN.label).toBe("Open");
        expect(PRODEV_STATUS_LABELS.FINISHED.label).toBe("Selesai");
    });
});
