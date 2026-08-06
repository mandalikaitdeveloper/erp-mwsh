import { describe, test, expect } from "bun:test";
import {
    resolveEmptyBatchOutcome,
    type ForecastSkipReason,
} from "../../modules/application/forecast/internal/forecast.run.shared.js";

const anchor = { month: 7, year: 2026 };

describe("resolveEmptyBatchOutcome", () => {
    test("bulk run: returns a zero-processed success result when every FG lacks anchor issuance", () => {
        const skippedReasons = new Map<string, ForecastSkipReason>([
            ["FG-001", "NO_ANCHOR_ISSUANCE"],
            ["FG-002", "NO_ANCHOR_ISSUANCE"],
        ]);
        const result = resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedFgIds: ["FG-001", "FG-002"],
            skippedReasons,
            anchor,
        });
        expect(result.processed_fg_count).toBe(0);
        expect(result.processed_record_count).toBe(0);
        expect(result.skipped_fg_count).toBe(2);
        expect(result.skipped_fgs).toEqual(["FG-001", "FG-002"]);
        expect(result.message).toContain("7/2026");
    });

    test("bulk run: returns a zero-processed success result when every FG has ratio out of range", () => {
        const skippedReasons = new Map<string, ForecastSkipReason>([
            ["FG-001", "SYSTEM_RATIO_OUT_OF_RANGE"],
        ]);
        const result = resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedFgIds: ["FG-001"],
            skippedReasons,
            anchor,
        });
        expect(result.processed_fg_count).toBe(0);
        expect(result.skipped_fg_count).toBe(1);
        expect(result.message).toContain("system ratio");
    });

    test("targeted run: throws when the single requested FG lacks anchor issuance", () => {
        const skippedReasons = new Map<string, ForecastSkipReason>([
            ["FG-001", "NO_ANCHOR_ISSUANCE"],
        ]);
        expect(() =>
            resolveEmptyBatchOutcome({
                isTargetedRun: true,
                skippedFgIds: ["FG-001"],
                skippedReasons,
                anchor,
            }),
        ).toThrow("Tidak ada data issuance pada bulan anchor 7/2026");
    });

    test("targeted run: throws when the single requested FG has ratio out of range", () => {
        const skippedReasons = new Map<string, ForecastSkipReason>([
            ["FG-001", "SYSTEM_RATIO_OUT_OF_RANGE"],
        ]);
        expect(() =>
            resolveEmptyBatchOutcome({
                isTargetedRun: true,
                skippedFgIds: ["FG-001"],
                skippedReasons,
                anchor,
            }),
        ).toThrow("system ratio di luar batas");
    });
});
