import { describe, test, expect } from "bun:test";
import {
    prepareRmRunCandidates,
    resolveEmptyBatchOutcome,
    type ForecastRmSkipReason,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.run.shared.js";
import type { SelectedRM } from "../../../modules/application/forecast/rm/internal/rm-forecast.types.shared.js";

const rm = (overrides: Partial<SelectedRM> = {}): SelectedRM => ({
    id: "rm-1",
    slug: "kain-katun",
    barcode: "RM-001",
    name: "Kain Katun",
    forecast_param: null,
    ...overrides,
});

const anchor = { month: 1, year: 2026 };
const histPeriods = Array.from({ length: 14 }, (_, i) => ({ month: (i % 12) + 1, year: 2025 }));
const monthsRange = [{ month: 1, year: 2026 }];

describe("prepareRmRunCandidates — eligibility & skip reasons", () => {
    test("skips an RM with no anchor-month issuance (NO_ANCHOR_ISSUANCE)", () => {
        const { batch, skippedRmIds, skippedReasons } = prepareRmRunCandidates({
            rms: [rm()],
            isTargetedRun: false,
            anchor,
            histPeriods,
            monthsRange,
            horizon: 1,
            modelUsed: "AUTO",
            useLeadTime: true,
            fgForecastActive: true,
            issuanceMap: new Map(),
            stockMap: new Map(),
            leadTimeMap: new Map([["rm-1", 14]]),
            zValueMap: new Map(),
        });
        expect(batch).toHaveLength(0);
        expect(skippedRmIds).toEqual(["RM-001"]);
        expect(skippedReasons.get("RM-001")).toBe("NO_ANCHOR_ISSUANCE");
    });

    test("skips an RM with no preferred-supplier lead time (NO_PREFERRED_SUPPLIER)", () => {
        const issuanceMap = new Map([["rm-1|2026|1", 100]]);
        const { batch, skippedRmIds, skippedReasons } = prepareRmRunCandidates({
            isTargetedRun: false,
            anchor,
            histPeriods,
            monthsRange,
            horizon: 1,
            modelUsed: "AUTO",
            useLeadTime: true,
            fgForecastActive: true,
            issuanceMap,
            stockMap: new Map(),
            leadTimeMap: new Map(),
            zValueMap: new Map(),
            rms: [rm()],
        });
        expect(batch).toHaveLength(0);
        expect(skippedRmIds).toEqual(["RM-001"]);
        expect(skippedReasons.get("RM-001")).toBe("NO_PREFERRED_SUPPLIER");
    });

    test("includes an eligible RM with anchor issuance and a preferred-supplier lead time", () => {
        const issuanceMap = new Map([
            ["rm-1|2026|1", 100],
            ["rm-1|2025|12", 90],
            ["rm-1|2025|11", 80],
        ]);
        const { batch, skippedRmIds } = prepareRmRunCandidates({
            isTargetedRun: false,
            anchor,
            histPeriods,
            monthsRange,
            horizon: 1,
            modelUsed: "AUTO",
            useLeadTime: true,
            fgForecastActive: true,
            issuanceMap,
            stockMap: new Map([["rm-1", 50]]),
            leadTimeMap: new Map([["rm-1", 14]]),
            zValueMap: new Map([["rm-1", 1.8]]),
            rms: [rm()],
        });
        expect(skippedRmIds).toEqual([]);
        expect(batch).toHaveLength(1);
        expect(batch[0]!.rm_id).toBe("rm-1");
        expect(batch[0]!.current_stock).toBe(50);
    });

    test("defaults z_value to 1.65 when no RawMaterialForecastParam row exists", () => {
        const issuanceMap = new Map([
            ["rm-1|2026|1", 100],
            ["rm-1|2025|12", 90],
        ]);
        const { ssSeed } = prepareRmRunCandidates({
            isTargetedRun: false,
            anchor,
            histPeriods,
            monthsRange,
            horizon: 1,
            modelUsed: "AUTO",
            useLeadTime: true,
            fgForecastActive: true,
            issuanceMap,
            stockMap: new Map(),
            leadTimeMap: new Map([["rm-1", 14]]),
            zValueMap: new Map(),
            rms: [rm()],
        });
        expect(ssSeed.get("rm-1")!.z_value).toBe(1.65);
    });

    test("fgForecastActive=false zeroes safety-stock qty and ratio even when a preferred-supplier lead time exists", () => {
        const issuanceMap = new Map([
            ["rm-1|2026|1", 100],
            ["rm-1|2025|12", 100],
            ["rm-1|2025|11", 100],
        ]);
        const active = prepareRmRunCandidates({
            isTargetedRun: false,
            anchor,
            histPeriods,
            monthsRange,
            horizon: 1,
            modelUsed: "AUTO",
            useLeadTime: true,
            fgForecastActive: true,
            issuanceMap,
            stockMap: new Map(),
            leadTimeMap: new Map([["rm-1", 60]]),
            zValueMap: new Map(),
            rms: [rm()],
        });
        const inactive = prepareRmRunCandidates({
            isTargetedRun: false,
            anchor,
            histPeriods,
            monthsRange,
            horizon: 1,
            modelUsed: "AUTO",
            useLeadTime: true,
            fgForecastActive: false,
            issuanceMap,
            stockMap: new Map(),
            leadTimeMap: new Map([["rm-1", 60]]),
            zValueMap: new Map(),
            rms: [rm()],
        });
        expect(active.ssSeed.get("rm-1")!.ss_qty).toBeGreaterThan(0);
        expect(inactive.ssSeed.get("rm-1")!.ss_qty).toBe(0);
        expect(inactive.ssSeed.get("rm-1")!.ss_ratio).toBe(0);
    });

    test("useLeadTime=false ignores lead time in the safety-stock factor (matches FG's leadTimeFactor semantics)", () => {
        const issuanceMap = new Map([
            ["rm-1|2026|1", 100],
            ["rm-1|2025|12", 100],
            ["rm-1|2025|11", 100],
        ]);
        const withLeadTime = prepareRmRunCandidates({
            isTargetedRun: false,
            anchor,
            histPeriods,
            monthsRange,
            horizon: 1,
            modelUsed: "AUTO",
            useLeadTime: true,
            fgForecastActive: true,
            issuanceMap,
            stockMap: new Map(),
            leadTimeMap: new Map([["rm-1", 60]]),
            zValueMap: new Map(),
            rms: [rm()],
        });
        const withoutLeadTime = prepareRmRunCandidates({
            isTargetedRun: false,
            anchor,
            histPeriods,
            monthsRange,
            horizon: 1,
            modelUsed: "AUTO",
            useLeadTime: false,
            fgForecastActive: true,
            issuanceMap,
            stockMap: new Map(),
            leadTimeMap: new Map([["rm-1", 60]]),
            zValueMap: new Map(),
            rms: [rm()],
        });
        // lead_time=60 > 30 → sqrt(60/30) > 1 → SS qty strictly larger than the useLeadTime:false run
        expect(withLeadTime.ssSeed.get("rm-1")!.ss_qty).toBeGreaterThan(
            withoutLeadTime.ssSeed.get("rm-1")!.ss_qty,
        );
    });
});

describe("resolveEmptyBatchOutcome", () => {
    test("bulk run: returns a zero-processed success result when every RM lacks anchor issuance", () => {
        const skippedReasons = new Map<string, ForecastRmSkipReason>([
            ["RM-001", "NO_ANCHOR_ISSUANCE"],
            ["RM-002", "NO_ANCHOR_ISSUANCE"],
        ]);
        const result = resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedRmIds: ["RM-001", "RM-002"],
            skippedReasons,
            anchor,
        });
        expect(result.processed_rm_count).toBe(0);
        expect(result.processed_record_count).toBe(0);
        expect(result.skipped_rm_count).toBe(2);
        expect(result.skipped_rms).toEqual(["RM-001", "RM-002"]);
        expect(result.message).toContain("1/2026");
    });

    test("bulk run: returns a zero-processed success result when every RM has ratio out of range", () => {
        const skippedReasons = new Map<string, ForecastRmSkipReason>([
            ["RM-001", "SYSTEM_RATIO_OUT_OF_RANGE"],
        ]);
        const result = resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedRmIds: ["RM-001"],
            skippedReasons,
            anchor,
        });
        expect(result.processed_rm_count).toBe(0);
        expect(result.skipped_rm_count).toBe(1);
        expect(result.message).toContain("system ratio");
    });

    test("targeted run: throws when the single requested RM lacks anchor issuance", () => {
        const skippedReasons = new Map<string, ForecastRmSkipReason>([
            ["RM-001", "NO_ANCHOR_ISSUANCE"],
        ]);
        expect(() =>
            resolveEmptyBatchOutcome({
                isTargetedRun: true,
                skippedRmIds: ["RM-001"],
                skippedReasons,
                anchor,
            }),
        ).toThrow("Tidak ada penjualan RM dari BOM (anchor 1/2026)");
    });

    test("targeted run: throws with the supplier message when the single requested RM lacks a preferred supplier", () => {
        const skippedReasons = new Map<string, ForecastRmSkipReason>([
            ["RM-001", "NO_PREFERRED_SUPPLIER"],
        ]);
        expect(() =>
            resolveEmptyBatchOutcome({
                isTargetedRun: true,
                skippedRmIds: ["RM-001"],
                skippedReasons,
                anchor,
            }),
        ).toThrow("tidak ada supplier utama (preferred) dengan lead time");
    });

    test("targeted run: throws when the single requested RM has ratio out of range", () => {
        const skippedReasons = new Map<string, ForecastRmSkipReason>([
            ["RM-001", "SYSTEM_RATIO_OUT_OF_RANGE"],
        ]);
        expect(() =>
            resolveEmptyBatchOutcome({
                isTargetedRun: true,
                skippedRmIds: ["RM-001"],
                skippedReasons,
                anchor,
            }),
        ).toThrow("system ratio di luar batas");
    });
});