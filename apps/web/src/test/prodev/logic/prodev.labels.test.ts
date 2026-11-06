import { describe, expect, it } from "vitest";
import { formatLaunchPeriod, PRODEV_STATUS_LABELS } from "@/features/prodev/prodev.labels";

describe("prodev labels", () => {
    it("formats the launch period as a short Indonesian month and the year", () => {
        expect(formatLaunchPeriod(1, 2027)).toBe("Jan 2027");
        expect(formatLaunchPeriod(2, 2027)).toBe("Feb 2027");
        expect(formatLaunchPeriod(8, 2026)).toBe("Agu 2026");
        expect(formatLaunchPeriod(12, 2026)).toBe("Des 2026");
    });

    it("labels both statuses in Indonesian", () => {
        expect(PRODEV_STATUS_LABELS.OPEN.label).toBe("Open");
        expect(PRODEV_STATUS_LABELS.FINISHED.label).toBe("Selesai");
    });
});
