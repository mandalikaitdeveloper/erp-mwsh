import { describe, test, expect } from "bun:test";
import {
    prepareRunCandidates,
    resolveEmptyBatchOutcome,
    type ForecastSkipReason,
} from "../../modules/application/forecast/internal/forecast.run.shared.js";
import type { SelectedItem } from "../../modules/application/forecast/internal/forecast.types.shared.js";

const anchor = { month: 7, year: 2026 };

describe("resolveEmptyBatchOutcome", () => {
    test("bulk run: returns a zero-processed success result when every FG lacks anchor issuance", () => {
        const skippedReasons = new Map<string, ForecastSkipReason>([
            ["SKU-001", "NO_ANCHOR_ISSUANCE"],
            ["SKU-002", "NO_ANCHOR_ISSUANCE"],
        ]);
        const result = resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedItemIds: ["SKU-001", "SKU-002"],
            skippedReasons,
            anchor,
        });
        expect(result.processed_fg_count).toBe(0);
        expect(result.processed_record_count).toBe(0);
        expect(result.skipped_fg_count).toBe(2);
        expect(result.skipped_items).toEqual(["SKU-001", "SKU-002"]);
        expect(result.message).toContain("7/2026");
    });

    test("bulk run: returns a zero-processed success result when every FG has ratio out of range", () => {
        const skippedReasons = new Map<string, ForecastSkipReason>([
            ["SKU-001", "SYSTEM_RATIO_OUT_OF_RANGE"],
        ]);
        const result = resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedItemIds: ["SKU-001"],
            skippedReasons,
            anchor,
        });
        expect(result.processed_fg_count).toBe(0);
        expect(result.skipped_fg_count).toBe(1);
        expect(result.message).toContain("system ratio");
    });

    test("targeted run: throws when the single requested FG lacks anchor issuance", () => {
        const skippedReasons = new Map<string, ForecastSkipReason>([
            ["SKU-001", "NO_ANCHOR_ISSUANCE"],
        ]);
        expect(() =>
            resolveEmptyBatchOutcome({
                isTargetedRun: true,
                skippedItemIds: ["SKU-001"],
                skippedReasons,
                anchor,
            }),
        ).toThrow("Tidak ada data issuance pada bulan anchor 7/2026");
    });

    test("targeted run: throws when the single requested FG has ratio out of range", () => {
        const skippedReasons = new Map<string, ForecastSkipReason>([
            ["SKU-001", "SYSTEM_RATIO_OUT_OF_RANGE"],
        ]);
        expect(() =>
            resolveEmptyBatchOutcome({
                isTargetedRun: true,
                skippedItemIds: ["SKU-001"],
                skippedReasons,
                anchor,
            }),
        ).toThrow("system ratio di luar batas");
    });
});

describe("prepareRunCandidates metric selection", () => {
    const item: SelectedItem = { id: "item-1", sku: "SKU-1", name: "Item 1", category: { name: "Kategori" }, size: null, unit: { name: "Unit" }, forecast_param: null };
    const common = {
        items: [item],
        isTargetedRun: true,
        anchor: { month: 12, year: 2025 },
        histPeriods: [
            { month: 9, year: 2025 },
            { month: 10, year: 2025 },
            { month: 11, year: 2025 },
            { month: 12, year: 2025 },
        ],
        monthsRange: [{ month: 1, year: 2026 }],
        horizon: 1,
        modelUsed: "AUTO" as const,
        useLeadTime: false,
        issuanceMap: new Map([
            ["item-1|2025|9", 100],
            ["item-1|2025|10", 120],
            ["item-1|2025|11", 90],
            ["item-1|2025|12", 130],
        ]),
        stockMap: new Map([["item-1", 0]]),
    };

    test("stores MAPE when inactive metric selection is requested", () => {
        const result = prepareRunCandidates({
            ...common,
            selectionMetric: "MAPE",
            mapeThreshold: 25,
        });
        expect(result.batch[0]?.mape).not.toBeNull();
    });

    test("stores no MAPE when MAE selection is requested", () => {
        const result = prepareRunCandidates({
            ...common,
            selectionMetric: "MAE",
            mapeThreshold: null,
        });
        expect(result.batch[0]?.mape).toBeNull();
    });
});

describe("prepareRunCandidates tiny engine output", () => {
    const item: SelectedItem = { id: "item-2", sku: "SKU-2", name: "Item 2", category: { name: "Kategori" }, size: null, unit: { name: "Unit" }, forecast_param: null };

    test("THETA history [33, 3] stores a 0 forecast and a 0 safety ratio, not an overflowing ratio", () => {
        const result = prepareRunCandidates({
            items: [item],
            isTargetedRun: true,
            anchor: { month: 12, year: 2025 },
            histPeriods: [{ month: 11, year: 2025 }, { month: 12, year: 2025 }],
            monthsRange: [{ month: 1, year: 2026 }],
            horizon: 1,
            modelUsed: "THETA",
            useLeadTime: false,
            selectionMetric: "MAE",
            mapeThreshold: null,
            issuanceMap: new Map([["item-2|2025|11", 33], ["item-2|2025|12", 3]]),
            stockMap: new Map([["item-2", 0]]),
        });
        expect(result.batch[0]?.base_forecast).toBe(0);
        expect(result.ssSeed.get("item-2")?.ss_ratio).toBe(0);
        expect(result.ssSeed.get("item-2")?.avg_forecast).toBe(0);
    });
});
