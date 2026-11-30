import { afterEach, beforeEach, describe, test, expect } from "bun:test";
import type { ForecastSetting, RmForecastModelDecision } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { FORECAST_PERIOD_RANGE_ERROR } from "@erp/shared/forecast/forecast-period";
import {
    processRmRunChunk,
    prepareRmRunCandidates,
    findEligibleRmsForRun,
    readRmPreviousModels,
    runRmForecast,
    resolveEmptyBatchOutcome,
    type ForecastRmSkipReason,
    type RmRunLookupDb,
    type RunForecastRmRequest,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.run.shared.js";
import { resetForecastRmByRm } from "../../../modules/application/forecast/rm/internal/rm-forecast.reset.shared.js";
import type { SelectedRM } from "../../../modules/application/forecast/rm/internal/rm-forecast.types.shared.js";
import {
    CONCRETE_MODELS,
    runForecastEngine,
    type ConcreteForecastModel,
    type ForecastAccuracyMetric,
} from "../../../lib/planning/forecast.engine.js";

const rm = (overrides: Partial<SelectedRM> = {}): SelectedRM => ({
    id: "rm-1",
    slug: "kain-katun",
    barcode: "RM-001",
    name: "Kain Katun",
    is_others: false,
    unit: null,
    forecast_param: null,
    ...overrides,
});

const anchor = { month: 1, year: 2026 };
const histPeriods = Array.from({ length: 14 }, (_, i) => ({ month: (i % 12) + 1, year: 2025 }));
const monthsRange = [{ month: 1, year: 2026 }];
const metricArgs = (selectionMetric: ForecastAccuracyMetric = "MAE") => ({
    selectionMetric,
    mapeThreshold: null,
    switchMargin: 2,
    previousModels: new Map<string, ConcreteForecastModel | null>(),
});
const PROCESS_RM_ID = "rm-non-uuid-mape";

async function cleanupProcessFixtures() {
    await prisma.rMForecast.deleteMany({ where: { rm_id: PROCESS_RM_ID } });
    await prisma.rMSafetyStock.deleteMany({ where: { rm_id: PROCESS_RM_ID } });
    await prisma.rawMaterial.deleteMany({ where: { id: PROCESS_RM_ID } });
}

beforeEach(cleanupProcessFixtures);
afterEach(cleanupProcessFixtures);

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
            ...metricArgs(),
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

    test("runs an RM with no preferred-supplier lead time without a lead-time adjustment", () => {
        const issuanceMap = new Map([["rm-1|2026|1", 100]]);
        const { batch, ssSeed, skippedRmIds } = prepareRmRunCandidates({
            isTargetedRun: false,
            anchor,
            histPeriods,
            monthsRange,
            horizon: 1,
            modelUsed: "AUTO",
            ...metricArgs(),
            useLeadTime: true,
            fgForecastActive: true,
            issuanceMap,
            stockMap: new Map(),
            leadTimeMap: new Map(),
            zValueMap: new Map(),
            rms: [rm()],
        });
        expect(batch).toHaveLength(1);
        expect(skippedRmIds).toEqual([]);
        expect(ssSeed.get("rm-1")?.lead_time_used).toBeNull();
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
            ...metricArgs(),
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
            ...metricArgs(),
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
            ...metricArgs(),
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
            ...metricArgs("MAPE"),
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
        const inactiveMape = inactive.batch[0]!.mape;
        expect(inactiveMape).not.toBeNull();
        expect(inactiveMape !== null && Number.isFinite(inactiveMape)).toBe(true);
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
            ...metricArgs(),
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
            ...metricArgs(),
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

// Monthly usage from January 2024 (index 0); every month has usage, so the engine history is 14 months.
const USAGE_PATTERN = [120, 95, 140, 110, 160, 105, 150, 125, 170, 115, 180, 130];
const usageAt = (index: number): number => USAGE_PATTERN[index % 12]! + index * 3;
const periodAt = (index: number) => ({ year: 2024 + Math.floor(index / 12), month: (index % 12) + 1 });
const usageIndexOf = (year: number, month: number): number => (year - 2024) * 12 + month - 1;
/** The 14 usage values before run period M, oldest first (BR2). */
const historyBefore = (year: number, month: number): number[] =>
    Array.from({ length: 14 }, (_, k) => usageAt(usageIndexOf(year, month) - 14 + k));

describe("prepareRmRunCandidates — RM mode decision (BR1, BR2, BR9)", () => {
    const runIndex = usageIndexOf(2026, 1);
    const rmModeHistPeriods = Array.from({ length: 14 }, (_, k) => periodAt(runIndex - 14 + k));
    const usageMap = new Map(
        rmModeHistPeriods.map((period, k) => [`rm-1|${period.year}|${period.month}`, historyBefore(2026, 1)[k]!]),
    );
    const rmModeArgs = {
        rms: [rm()],
        isTargetedRun: false,
        anchor: { month: 12, year: 2025 },
        histPeriods: rmModeHistPeriods,
        monthsRange: [{ month: 1, year: 2026 }],
        horizon: 1,
        selectionMetric: "MAPE" as const,
        mapeThreshold: null,
        switchMargin: 2,
        useLeadTime: false,
        issuanceMap: usageMap,
        stockMap: new Map<string, number>(),
        leadTimeMap: new Map<string, number>(),
        zValueMap: new Map<string, number>(),
    };

    test("Auto in the RM mode scores 6 points against the previous model and returns its decision", () => {
        const prepared = prepareRmRunCandidates({
            ...rmModeArgs,
            modelUsed: "AUTO",
            fgForecastActive: false,
            previousModels: new Map([["rm-1", "THETA"]]),
        });

        const expected = runForecastEngine("AUTO", historyBefore(2026, 1), 1, {
            selectionMetric: "MAPE",
            mapeThreshold: null,
            metricMode: "ROLLING",
            scoringWindow: 6,
            incumbent: { previousModel: "THETA", margin: 2, threshold: null },
        });
        expect(prepared.decisions.get("rm-1")).toEqual(expected.decision!);
        expect(prepared.batch[0]!.model_used).toBe(expected.decision!.chosenModel);
        expect(prepared.batch[0]!.mape).toBe(expected.decision!.chosenMape);
    });

    test("a manual model in the RM mode gets a MANUAL decision without previous MAPE and best model", () => {
        const prepared = prepareRmRunCandidates({
            ...rmModeArgs,
            modelUsed: "THETA",
            fgForecastActive: false,
            previousModels: new Map([["rm-1", "ETS"]]),
        });

        const sixPointMape = runForecastEngine("THETA", historyBefore(2026, 1), 1, {
            selectionMetric: "MAPE",
            mapeThreshold: null,
            metricMode: "ROLLING",
            scoringWindow: 6,
        }).mape;
        expect(prepared.decisions.get("rm-1")).toEqual({
            previousModel: "ETS",
            previousMape: null,
            bestModel: null,
            bestMape: null,
            chosenModel: "THETA",
            chosenMape: sixPointMape,
            reason: "MANUAL",
        });
        expect(prepared.batch[0]!.mape).toBe(sixPointMape);
    });

    test("FG Forecast active keeps the current pick and window and returns no decision (BR11)", () => {
        const prepared = prepareRmRunCandidates({
            ...rmModeArgs,
            selectionMetric: "MAE",
            modelUsed: "AUTO",
            fgForecastActive: true,
            previousModels: new Map([["rm-1", "THETA"]]),
        });

        const current = runForecastEngine("AUTO", historyBefore(2026, 1), 1, {
            selectionMetric: "MAE",
            mapeThreshold: null,
            metricMode: "ROLLING",
        });
        expect(prepared.decisions.size).toBe(0);
        expect(prepared.batch[0]!.model_used).toBe(current.modelActuallyUsed);
        expect(prepared.batch[0]!.mape).toBe(current.mape);
    });
});

describe("findEligibleRmsForRun", () => {
    test("global run isolates and skips RM rows that fail SELECT decoding", async () => {
        const db: RmRunLookupDb = {
            rawMaterial: {
                findMany: async (args) => {
                    const id = typeof args?.where === "object" && args.where !== null && "id" in args.where
                        ? String(args.where.id)
                        : undefined;
                    if (!id) {
                        throw new Error("Invalid byte sequence");
                    }
                    if (id === "rm-bad") {
                        throw new Error("Invalid byte sequence");
                    }
                    return [rm({ id, barcode: id })];
                },
            },
            $queryRaw: (() => Promise.resolve([{ id: "rm-good" }, { id: "rm-bad" }])) as RmRunLookupDb["$queryRaw"],
        };

        const result = await findEligibleRmsForRun(db, undefined);

        expect(result.rms.map((item) => item.id)).toEqual(["rm-good"]);
        expect(result.skippedRmIds).toEqual(["rm-bad"]);
    });

    test("matches invalid-byte decoding errors without case sensitivity", async () => {
        const db: RmRunLookupDb = {
            rawMaterial: {
                findMany: async (args) => {
                    const id = "id" in args.where ? String(args.where.id) : undefined;
                    if (!id || id === "rm-bad") throw new Error("invalid BYTE sequence for encoding UTF8");
                    return [rm({ id, barcode: id })];
                },
            },
            $queryRaw: (() => Promise.resolve([{ id: "rm-good" }, { id: "rm-bad" }])) as RmRunLookupDb["$queryRaw"],
        };

        const result = await findEligibleRmsForRun(db, undefined);

        expect(result.rms.map((item) => item.id)).toEqual(["rm-good"]);
        expect(result.skippedRmIds).toEqual(["rm-bad"]);
    });

    test("global run returns a skipped result when every RM row is corrupt", async () => {
        const db = {
            rawMaterial: { findMany: async () => { throw new Error("invalid byte sequence"); } },
            $queryRaw: async () => [{ id: "rm-corrupt" }],
        };

        const result = await runRmForecast(
            db as never,
            { start_month: 1, start_year: 2026, horizon: 1, model_used: "AUTO" },
            "rm-run-shared@test.local",
        );

        expect(result).toMatchObject({
            processed_rm_count: 0,
            processed_record_count: 0,
            skipped_rm_count: 1,
            skipped_rms: ["rm-corrupt"],
        });
    });

    test("rejects a run whose last period passes year 2100 before any query", async () => {
        const db = {
            rawMaterial: { findMany: async () => { throw new Error("must not query"); } },
            $queryRaw: async () => { throw new Error("must not query"); },
        };

        await expect(runRmForecast(
            db as never,
            { start_month: 12, start_year: 2100, horizon: 12, model_used: "AUTO" },
            "rm-run-shared@test.local",
        )).rejects.toThrow(FORECAST_PERIOD_RANGE_ERROR);
    });

    test("targeted run does not swallow SELECT decoding failures", async () => {
        const db: RmRunLookupDb = {
            rawMaterial: {
                findMany: async () => {
                    throw new Error("Invalid byte sequence");
                },
            },
            $queryRaw: (() => Promise.resolve([])) as RmRunLookupDb["$queryRaw"],
        };

        await expect(findEligibleRmsForRun(db, "rm-bad")).rejects.toThrow("Invalid byte sequence");
    });
});

describe("processRmRunChunk", () => {
    test("revalidates deleted_at while holding the RM row lock", async () => {
        await prisma.rawMaterial.create({
            data: {
                id: PROCESS_RM_ID,
                barcode: "RM-NON-UUID-MAPE",
                slug: "rm-non-uuid-mape",
                name: "RM Non UUID MAPE",
                deleted_at: new Date(),
                updated_by: "rm-run-shared@test.local",
            },
        });

        await expect(prisma.$transaction((tx) => processRmRunChunk({
            tx,
            chunkRmIds: [PROCESS_RM_ID],
            isTargetedRun: true,
            rowsByRm: new Map(),
            safetyStockSeeds: new Map(),
            existingAdditionalRatios: new Map(),
            monthsRange: [{ month: 1, year: 2026 }],
            startMonth: 1,
            startYear: 2026,
            generatedIn: "2026-01-01",
            actorEmail: "rm-run-shared@test.local",
            fgForecastActive: true,
        }))).rejects.toThrow("RM tidak ditemukan / tidak eligible forecast");
    });

    test("persists forecast MAPE and RM safety stock values for string RM IDs", async () => {
        await prisma.rawMaterial.create({
            data: {
                id: PROCESS_RM_ID,
                barcode: "RM-NON-UUID-MAPE",
                slug: "rm-non-uuid-mape",
                name: "RM Non UUID MAPE",
                is_others: false,
                updated_by: "rm-run-shared@test.local",
            },
        });

        await prisma.$transaction(async (tx) => {
            const result = await processRmRunChunk({
                tx,
                chunkRmIds: [PROCESS_RM_ID],
                isTargetedRun: true,
                rowsByRm: new Map([
                    [
                        PROCESS_RM_ID,
                        [
                            {
                                rm_id: PROCESS_RM_ID,
                                month: 1,
                                year: 2026,
                                base_forecast: 120,
                                trend: "UP",
                                model_used: "LINEAR_REGRESSION",
                                system_ratio: 20,
                                is_actionable: true,
                                absolute_error: 7,
                                mape: 12.3456,
                                current_stock: 10,
                            },
                        ],
                    ],
                ]),
                safetyStockSeeds: new Map([
                    [
                        PROCESS_RM_ID,
                        {
                            rm_id: PROCESS_RM_ID,
                            mae: 7,
                            ss_qty: 20,
                            ss_ratio: 5,
                            z_value: 1.65,
                            lead_time_used: 14,
                            total_forecast: 120,
                            avg_forecast: 120,
                        },
                    ],
                ]),
                existingAdditionalRatios: new Map(),
                monthsRange: [{ month: 1, year: 2026 }],
                startMonth: 1,
                startYear: 2026,
                generatedIn: "2026-01-01",
                actorEmail: "rm-run-shared@test.local",
                fgForecastActive: true,
            });

            expect(result.recordCount).toBe(1);
            expect(result.rmCount).toBe(1);
            expect(result.skippedRmIds).toEqual([]);
        });

        const forecast = await prisma.rMForecast.findUniqueOrThrow({
            where: { rm_id_month_year: { rm_id: PROCESS_RM_ID, month: 1, year: 2026 } },
        });
        const safetyStock = await prisma.rMSafetyStock.findUniqueOrThrow({
            where: { rm_id_month_year: { rm_id: PROCESS_RM_ID, month: 1, year: 2026 } },
        });

        expect(Number(forecast.mape)).toBe(12.3456);
        expect(Number(safetyStock.mean_absolute_error)).toBe(7);
        expect(Number(safetyStock.safety_stock_quantity)).toBe(20);
        expect(Number(safetyStock.safety_stock_ratio)).toBe(5);
        expect(Number(safetyStock.need_produce)).toBe(Number(forecast.need_produce));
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
        ).toThrow("Tidak ada pemakaian RM dari BOM atau RM issuance (anchor 1/2026)");
    });

    test("bulk run: counts each skip reason when the reasons are mixed", () => {
        const skippedReasons = new Map<string, ForecastRmSkipReason>([
            ["RM-001", "NO_ANCHOR_ISSUANCE"],
            ["RM-002", "SYSTEM_RATIO_OUT_OF_RANGE"],
        ]);
        const result = resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedRmIds: ["RM-001", "RM-002"],
            skippedReasons,
            anchor,
        });
        expect(result.message).toContain("1 RM tanpa pemakaian di anchor 1/2026, 1 RM dengan system ratio di luar batas");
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

const DECISION_PREFIX = "msm-t8-";
const DECISION_ACTOR = "rm-model-decision@test.local";
const DECISION_CHANNEL_CODE = "MSM-T8-CH";

type DecisionValues = {
    previous_model: string | null;
    previous_mape: number | null;
    best_model: string | null;
    best_mape: number | null;
    chosen_model: string;
    chosen_mape: number | null;
    reason: string;
    margin_used: number;
    threshold_used: number | null;
};

const decimalOrNull = (value: { toString(): string } | null): number | null =>
    value === null ? null : Number(value);

const decisionValues = (row: RmForecastModelDecision | null): DecisionValues | null =>
    row && {
        previous_model: row.previous_model,
        previous_mape: decimalOrNull(row.previous_mape),
        best_model: row.best_model,
        best_mape: decimalOrNull(row.best_mape),
        chosen_model: row.chosen_model,
        chosen_mape: decimalOrNull(row.chosen_mape),
        reason: row.reason,
        margin_used: Number(row.margin_used),
        threshold_used: decimalOrNull(row.threshold_used),
    };

/** The 6-point MAPE of every candidate for a run of period M, as the engine scores it (BR2). */
const windowScores = (year: number, month: number): Record<ConcreteForecastModel, number> => {
    const scores = {} as Record<ConcreteForecastModel, number>;
    for (const model of CONCRETE_MODELS) {
        const mape = runForecastEngine(model, historyBefore(year, month), 1, {
            selectionMetric: "MAPE",
            mapeThreshold: null,
            metricMode: "ROLLING",
            scoringWindow: 6,
        }).mape;
        if (mape === null) throw new Error(`fixture: ${model} has no MAPE`);
        scores[model] = mape;
    }
    return scores;
};

/** The lowest MAPE; a tie keeps the earlier candidate. */
const lowestOf = (scores: Record<ConcreteForecastModel, number>): ConcreteForecastModel =>
    CONCRETE_MODELS.reduce((best, model) => (scores[model] < scores[best] ? model : best), CONCRETE_MODELS[0]);

const thetaGapInHundredths = (scores: Record<ConcreteForecastModel, number>): number =>
    Math.round(scores.THETA * 100) - Math.round(scores[lowestOf(scores)] * 100);
/** A margin 0.01 below the THETA gap: Auto changes from THETA (BR6). */
const marginBelowGap = (scores: Record<ConcreteForecastModel, number>): number => (thetaGapInHundredths(scores) - 1) / 100;
/** A margin 1 above the THETA gap: Auto keeps THETA (BR7). */
const marginAboveGap = (scores: Record<ConcreteForecastModel, number>): number => (thetaGapInHundredths(scores) + 100) / 100;

type DecisionRm = { id: string; slug: string; barcode: string };

async function createUsageRm(suffix: string): Promise<DecisionRm> {
    const channel = await prisma.issuanceChannel.upsert({
        where: { code: DECISION_CHANNEL_CODE },
        create: { code: DECISION_CHANNEL_CODE, name: "Model Decision Channel", created_by: DECISION_ACTOR },
        update: {},
    });
    const created = await prisma.rawMaterial.create({
        data: {
            id: `${DECISION_PREFIX}${suffix}`,
            barcode: `MSM-T8-${suffix.toUpperCase()}`,
            slug: `${DECISION_PREFIX}${suffix}`,
            name: `Model Decision ${suffix}`,
            is_others: true,
            updated_by: DECISION_ACTOR,
        },
    });
    await prisma.rMIssuance.createMany({
        data: Array.from({ length: 36 }, (_, index) => ({
            rm_id: created.id,
            channel_id: channel.id,
            ...periodAt(index),
            qty: usageAt(index),
            created_by: DECISION_ACTOR,
        })),
    });
    return { id: created.id, slug: created.slug, barcode: created.barcode! };
}

async function cleanupDecisionFixtures() {
    await prisma.rMSafetyStock.deleteMany({ where: { rm_id: { startsWith: DECISION_PREFIX } } });
    await prisma.rMForecast.deleteMany({ where: { rm_id: { startsWith: DECISION_PREFIX } } });
    // Deleting the RM cascades to its issuance and its model decisions.
    await prisma.rawMaterial.deleteMany({ where: { id: { startsWith: DECISION_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: DECISION_CHANNEL_CODE } });
    await prisma.loggingActivity.deleteMany({ where: { email: DECISION_ACTOR } });
}

async function setRunSettings(data: {
    fg_forecast_active?: boolean;
    auto_switch_margin?: number;
    auto_mape_threshold?: number | null;
}) {
    await prisma.forecastSetting.update({ where: { id: 1 }, data });
}

async function seedDecision(
    rmId: string,
    year: number,
    month: number,
    chosenModel: ConcreteForecastModel,
    previousModel: ConcreteForecastModel | null = null,
) {
    await prisma.rmForecastModelDecision.create({
        data: {
            rm_id: rmId,
            year,
            month,
            previous_model: previousModel,
            chosen_model: chosenModel,
            reason: "MANUAL",
            margin_used: 2,
            updated_by: DECISION_ACTOR,
        },
    });
}

async function seedForecastRow(
    rmId: string,
    year: number,
    month: number,
    modelUsed: ConcreteForecastModel,
    status: "DRAFT" | "FINALIZED" = "DRAFT",
) {
    await prisma.rMForecast.create({
        data: {
            rm_id: rmId,
            year,
            month,
            model_used: modelUsed,
            status,
            base_forecast: 111,
            final_forecast: 111,
            forecast_for: new Date(Date.UTC(year, month - 1, 1)),
            generated_in: new Date(Date.UTC(2026, 0, 1)),
            updated_by: DECISION_ACTOR,
        },
    });
}

const runFor = (
    rmSlug: string | undefined,
    year: number,
    month: number,
    modelUsed: RunForecastRmRequest["model_used"] = "AUTO",
) =>
    runRmForecast(
        prisma,
        { ...(rmSlug ? { rm_slug: rmSlug } : {}), start_year: year, start_month: month, horizon: 1, model_used: modelUsed },
        DECISION_ACTOR,
    );

const decisionOf = (rmId: string, year: number, month: number) =>
    prisma.rmForecastModelDecision.findUnique({ where: { rm_id_year_month: { rm_id: rmId, year, month } } });

const forecastOf = (rmId: string, year: number, month: number) =>
    prisma.rMForecast.findUnique({ where: { rm_id_month_year: { rm_id: rmId, month, year } } });

async function rmLockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting
        FROM pg_stat_activity
        WHERE datname = current_database()
          AND wait_event_type = 'Lock'
          AND query ILIKE '%FROM "raw_materials"%FOR UPDATE%'`;
    return row?.waiting ?? 0;
}

async function waitUntil(done: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

/** Holds the RM row lock; `beforeCommit` runs in the holder transaction after release. */
async function holdRmLock(
    rmId: string,
    beforeCommit: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<void>,
): Promise<{ release: () => Promise<void> }> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "raw_materials" WHERE id = ${rmId} FOR UPDATE`;
        taken();
        await released;
        await beforeCommit(tx);
    }, { timeout: 20_000 });
    await lockTaken;
    return { release: async () => { release(); await holder; } };
}

describe("runRmForecast — model decisions in the RM mode (BR3, BR9)", () => {
    let savedSetting: ForecastSetting;

    beforeEach(async () => {
        await cleanupDecisionFixtures();
        savedSetting = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
        await setRunSettings({ fg_forecast_active: false, auto_switch_margin: 2, auto_mape_threshold: null });
    });

    afterEach(async () => {
        await cleanupDecisionFixtures();
        await prisma.forecastSetting.update({
            where: { id: 1 },
            data: {
                fg_forecast_active: savedSetting.fg_forecast_active,
                auto_switch_margin: savedSetting.auto_switch_margin,
                auto_mape_threshold: savedSetting.auto_mape_threshold,
                model_decisions_since: savedSetting.model_decisions_since,
            },
        });
    });

    test("AC1: Auto changes from the previous THETA when its gap to the lowest MAPE is above the margin", async () => {
        const rmX = await createUsageRm("ac1");
        const november = windowScores(2026, 11);
        const best = lowestOf(november);
        expect(best).not.toBe("THETA");
        const margin = marginBelowGap(november);
        await setRunSettings({ auto_switch_margin: margin });
        await seedDecision(rmX.id, 2026, 10, "THETA");

        await runFor(rmX.slug, 2026, 11);

        expect(decisionValues(await decisionOf(rmX.id, 2026, 11))).toEqual({
            previous_model: "THETA",
            previous_mape: november.THETA,
            best_model: best,
            best_mape: november[best],
            chosen_model: best,
            chosen_mape: november[best],
            reason: "MARGIN",
            margin_used: margin,
            threshold_used: null,
        });
        const forecast = await forecastOf(rmX.id, 2026, 11);
        expect(forecast?.model_used).toBe(best);
        expect(Number(forecast?.mape)).toBe(november[best]);
    });

    test("AC2: Auto keeps THETA within the margin and stores its 6-point MAPE", async () => {
        const rmX = await createUsageRm("ac2");
        const november = windowScores(2026, 11);
        const best = lowestOf(november);
        const margin = marginAboveGap(november);
        await setRunSettings({ auto_switch_margin: margin });
        await seedDecision(rmX.id, 2026, 10, "THETA");

        await runFor(rmX.slug, 2026, 11);

        expect(decisionValues(await decisionOf(rmX.id, 2026, 11))).toEqual({
            previous_model: "THETA",
            previous_mape: november.THETA,
            best_model: best,
            best_mape: november[best],
            chosen_model: "THETA",
            chosen_mape: november.THETA,
            reason: "KEPT",
            margin_used: margin,
            threshold_used: null,
        });
        const forecast = await forecastOf(rmX.id, 2026, 11);
        expect(forecast?.model_used).toBe("THETA");
        expect(Number(forecast?.mape)).toBe(november.THETA);
    });

    test("AC6: an RM without a decision and without a month M−1 row gets the lowest MAPE as a new RM", async () => {
        const rmY = await createUsageRm("ac6");
        const november = windowScores(2026, 11);
        const best = lowestOf(november);

        await runFor(rmY.slug, 2026, 11);

        expect(decisionValues(await decisionOf(rmY.id, 2026, 11))).toEqual({
            previous_model: null,
            previous_mape: null,
            best_model: best,
            best_mape: november[best],
            chosen_model: best,
            chosen_mape: november[best],
            reason: "NEW",
            margin_used: 2,
            threshold_used: null,
        });
    });

    test("AC9, AC17: a rerun of November compares against the frozen previous THETA and keeps one November row", async () => {
        const rmX = await createUsageRm("ac9");
        const november = windowScores(2026, 11);
        const best = lowestOf(november);
        await seedDecision(rmX.id, 2026, 10, "THETA");
        await setRunSettings({ auto_switch_margin: marginBelowGap(november) });
        await runFor(rmX.slug, 2026, 11);
        expect((await decisionOf(rmX.id, 2026, 11))?.chosen_model).toBe(best);
        await runFor(rmX.slug, 2026, 10, "SIMPLE_MOVING_AVERAGE");
        expect((await decisionOf(rmX.id, 2026, 10))?.chosen_model).toBe("SIMPLE_MOVING_AVERAGE");
        await setRunSettings({ auto_switch_margin: marginAboveGap(november) });

        await runFor(rmX.slug, 2026, 11);

        const rows = await prisma.rmForecastModelDecision.findMany({ where: { rm_id: rmX.id, year: 2026, month: 11 } });
        expect(rows).toHaveLength(1);
        expect(decisionValues(rows[0]!)).toMatchObject({
            previous_model: "THETA",
            previous_mape: november.THETA,
            chosen_model: "THETA",
            reason: "KEPT",
        });
    });

    test("AC10: a manual THETA of October is the previous model of an Auto run in November", async () => {
        const rmX = await createUsageRm("ac10");
        const november = windowScores(2026, 11);
        await runFor(rmX.slug, 2026, 10, "THETA");
        await setRunSettings({ auto_switch_margin: marginAboveGap(november) });

        await runFor(rmX.slug, 2026, 11);

        expect(decisionValues(await decisionOf(rmX.id, 2026, 11))).toMatchObject({
            previous_model: "THETA",
            chosen_model: "THETA",
            reason: "KEPT",
        });
    });

    test("AC29: a manual October run stores the previous THETA without its MAPE and the chosen ETS with its MAPE", async () => {
        const rmX = await createUsageRm("ac29");
        const october = windowScores(2026, 10);
        await seedDecision(rmX.id, 2026, 9, "THETA");

        await runFor(rmX.slug, 2026, 10, "ETS");

        expect(decisionValues(await decisionOf(rmX.id, 2026, 10))).toEqual({
            previous_model: "THETA",
            previous_mape: null,
            best_model: null,
            best_mape: null,
            chosen_model: "ETS",
            chosen_mape: october.ETS,
            reason: "MANUAL",
            margin_used: 2,
            threshold_used: null,
        });
    });

    test("AC23: a manual THETA in the RM mode stores its 6-point MAPE, reason manual, and no best model", async () => {
        const rmX = await createUsageRm("ac23");
        const november = windowScores(2026, 11);
        const allPointMape = runForecastEngine("THETA", historyBefore(2026, 11), 1, {
            selectionMetric: "MAPE",
            mapeThreshold: null,
            metricMode: "ROLLING",
        }).mape!;
        expect(Math.round(allPointMape * 100)).not.toBe(Math.round(november.THETA * 100));

        await runFor(rmX.slug, 2026, 11, "THETA");

        expect(decisionValues(await decisionOf(rmX.id, 2026, 11))).toEqual({
            previous_model: null,
            previous_mape: null,
            best_model: null,
            best_mape: null,
            chosen_model: "THETA",
            chosen_mape: november.THETA,
            reason: "MANUAL",
            margin_used: 2,
            threshold_used: null,
        });
        expect(Number((await forecastOf(rmX.id, 2026, 11))?.mape)).toBe(november.THETA);
    });

    test("AC13: with FG Forecast active, Auto picks the lowest MAE over the current window and stores no decision", async () => {
        const rmX = await createUsageRm("ac13");
        await setRunSettings({ fg_forecast_active: true });
        const current = runForecastEngine("AUTO", historyBefore(2026, 11), 1, {
            selectionMetric: "MAE",
            mapeThreshold: null,
            metricMode: "ROLLING",
        });

        await runFor(rmX.slug, 2026, 11);

        expect(await prisma.rmForecastModelDecision.count({ where: { rm_id: rmX.id } })).toBe(0);
        const forecast = await forecastOf(rmX.id, 2026, 11);
        expect(forecast?.model_used).toBe(current.modelActuallyUsed);
        expect(Number(forecast?.mape)).toBeCloseTo(current.mape!, 4);
    });

    test("AC18: an RM skipped in October takes its previous model from the September decision", async () => {
        const rmX = await createUsageRm("ac18");
        const november = windowScores(2026, 11);
        await seedDecision(rmX.id, 2026, 9, "THETA");
        await setRunSettings({ auto_switch_margin: marginAboveGap(november) });

        await runFor(rmX.slug, 2026, 11);

        expect(decisionValues(await decisionOf(rmX.id, 2026, 11))).toMatchObject({
            previous_model: "THETA",
            chosen_model: "THETA",
            reason: "KEPT",
        });
    });

    test("AC19: a reset of November keeps its decision, and the next run of November keeps the frozen previous THETA", async () => {
        const rmX = await createUsageRm("ac19");
        const november = windowScores(2026, 11);
        await seedDecision(rmX.id, 2026, 10, "THETA");
        await setRunSettings({ auto_switch_margin: marginBelowGap(november) });
        await runFor(rmX.slug, 2026, 11);
        const first = await decisionOf(rmX.id, 2026, 11);
        expect(first?.previous_model).toBe("THETA");

        await resetForecastRmByRm(prisma, rmX.slug, 11, 2026, DECISION_ACTOR);
        expect(await forecastOf(rmX.id, 2026, 11)).toBeNull();
        expect((await decisionOf(rmX.id, 2026, 11))?.id).toBe(first!.id);
        await prisma.rmForecastModelDecision.update({
            where: { rm_id_year_month: { rm_id: rmX.id, year: 2026, month: 10 } },
            data: { chosen_model: "SIMPLE_MOVING_AVERAGE" },
        });
        await setRunSettings({ auto_switch_margin: marginAboveGap(november) });
        await runFor(rmX.slug, 2026, 11);

        const rerun = await decisionOf(rmX.id, 2026, 11);
        expect(rerun?.id).toBe(first!.id);
        expect(decisionValues(rerun)).toMatchObject({ previous_model: "THETA", chosen_model: "THETA", reason: "KEPT" });
        expect((await forecastOf(rmX.id, 2026, 11))?.model_used).toBe("THETA");
    });

    test("AC20: without a decision, an October row last written before the release time is the previous model", async () => {
        const rmX = await createUsageRm("ac20");
        const november = windowScores(2026, 11);
        await seedForecastRow(rmX.id, 2026, 10, "THETA");
        await prisma.$executeRaw`UPDATE "rm_forecasts" SET updated_at = '2026-11-30 09:00:00' WHERE rm_id = ${rmX.id}`;
        await prisma.$executeRaw`UPDATE "forecast_settings" SET model_decisions_since = '2026-12-01 10:00:00' WHERE id = 1`;
        await setRunSettings({ auto_switch_margin: marginAboveGap(november) });

        await runFor(rmX.slug, 2026, 11);

        expect(decisionValues(await decisionOf(rmX.id, 2026, 11))).toMatchObject({
            previous_model: "THETA",
            chosen_model: "THETA",
            reason: "KEPT",
        });
    });

    test("AC21: an October run with FG Forecast active does not count as the previous model", async () => {
        const rmX = await createUsageRm("ac21");
        const november = windowScores(2026, 11);
        await seedDecision(rmX.id, 2026, 9, "THETA");
        await setRunSettings({ fg_forecast_active: true });
        await runFor(rmX.slug, 2026, 10);
        const october = await forecastOf(rmX.id, 2026, 10);
        expect(october?.model_used).not.toBe("THETA");
        expect(await decisionOf(rmX.id, 2026, 10)).toBeNull();
        await setRunSettings({ fg_forecast_active: false, auto_switch_margin: marginAboveGap(november) });

        await runFor(rmX.slug, 2026, 11);

        expect(decisionValues(await decisionOf(rmX.id, 2026, 11))).toMatchObject({
            previous_model: "THETA",
            chosen_model: "THETA",
            reason: "KEPT",
        });
    });

    test("AC22: a FINALIZED November keeps its forecast and its decision when November runs again", async () => {
        const rmX = await createUsageRm("ac22");
        await seedForecastRow(rmX.id, 2026, 11, "THETA", "FINALIZED");
        await seedDecision(rmX.id, 2026, 11, "THETA", "THETA");
        const before = await decisionOf(rmX.id, 2026, 11);
        await setRunSettings({ auto_mape_threshold: 1 });

        const result = await runFor(rmX.slug, 2026, 11);

        expect(result.processed_record_count).toBe(0);
        const forecast = await forecastOf(rmX.id, 2026, 11);
        expect(forecast?.status).toBe("FINALIZED");
        expect(forecast?.model_used).toBe("THETA");
        expect(await decisionOf(rmX.id, 2026, 11)).toEqual(before);
    });

    test("AC28: a month M−1 row counts only when it was last written before the release time", async () => {
        const rmAfter = await createUsageRm("ac28-after");
        const rmBefore = await createUsageRm("ac28-before");
        const december = windowScores(2026, 12);
        await seedForecastRow(rmAfter.id, 2026, 11, "THETA");
        await seedForecastRow(rmBefore.id, 2026, 11, "THETA");
        await prisma.$executeRaw`UPDATE "forecast_settings" SET model_decisions_since = '2026-12-01 10:00:00' WHERE id = 1`;
        await prisma.$executeRaw`UPDATE "rm_forecasts" SET updated_at = '2026-12-01 11:00:00' WHERE rm_id = ${rmAfter.id}`;
        await prisma.$executeRaw`UPDATE "rm_forecasts" SET updated_at = '2026-11-30 10:00:00' WHERE rm_id = ${rmBefore.id}`;
        await setRunSettings({ auto_switch_margin: marginAboveGap(december) });

        await runFor(rmAfter.slug, 2026, 12);
        await runFor(rmBefore.slug, 2026, 12);

        expect(decisionValues(await decisionOf(rmAfter.id, 2026, 12))).toMatchObject({
            previous_model: null,
            previous_mape: null,
            chosen_model: lowestOf(december),
            reason: "NEW",
        });
        expect(decisionValues(await decisionOf(rmBefore.id, 2026, 12))).toMatchObject({
            previous_model: "THETA",
            previous_mape: december.THETA,
            chosen_model: "THETA",
            reason: "KEPT",
        });
    });

    test("AB5: a decision of M−1 committed between the read and the chunk lock skips the RM and keeps its rows", async () => {
        const rmX = await createUsageRm("ab5-x");
        const rmY = await createUsageRm("ab5-y");
        await seedForecastRow(rmX.id, 2026, 11, "MA3");
        const holder = await holdRmLock(rmX.id, async (tx) => {
            await tx.rmForecastModelDecision.create({
                data: { rm_id: rmX.id, year: 2026, month: 10, chosen_model: "SIMPLE_MOVING_AVERAGE", reason: "MANUAL", margin_used: 2 },
            });
        });

        const run = runFor(undefined, 2026, 11);
        await waitUntil(async () => (await rmLockWaiters()) >= 1);
        await holder.release();
        const result = await run;

        expect(result.skipped_rms).toContain(rmX.barcode);
        expect(await decisionOf(rmX.id, 2026, 11)).toBeNull();
        const keptRow = await forecastOf(rmX.id, 2026, 11);
        expect(keptRow?.model_used).toBe("MA3");
        expect(Number(keptRow?.base_forecast)).toBe(111);
        expect((await decisionOf(rmY.id, 2026, 11))?.reason).toBe("NEW");
    });

    test("AB5: a targeted run and a global run of the same period leave one decision with the first frozen previous model", async () => {
        const rmX = await createUsageRm("ab5-par");
        await seedDecision(rmX.id, 2026, 10, "THETA");

        const results = await Promise.allSettled([runFor(rmX.slug, 2026, 11), runFor(undefined, 2026, 11)]);

        expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
        const rows = await prisma.rmForecastModelDecision.findMany({ where: { rm_id: rmX.id, year: 2026, month: 11 } });
        expect(rows).toHaveLength(1);
        expect(rows[0]!.previous_model).toBe("THETA");
    });
});

describe("readRmPreviousModels (D09)", () => {
    beforeEach(cleanupDecisionFixtures);
    afterEach(cleanupDecisionFixtures);

    test("reads the previous models of 1 and of 500 RM with one query each, in the BR3 order", async () => {
        const rmOwn = await createUsageRm("read-own");
        const rmEarlier = await createUsageRm("read-earlier");
        await seedDecision(rmOwn.id, 2026, 11, "ETS", null);
        await seedDecision(rmOwn.id, 2026, 10, "THETA");
        await seedDecision(rmEarlier.id, 2026, 8, "MA3");
        await seedDecision(rmEarlier.id, 2026, 9, "THETA");
        await seedDecision(rmEarlier.id, 2026, 12, "ETS");
        let queries = 0;
        const countingDb = {
            $queryRaw: ((query: TemplateStringsArray, ...values: unknown[]) => {
                queries += 1;
                return prisma.$queryRaw(query, ...values);
            }) as typeof prisma.$queryRaw,
        };
        const manyIds = [rmOwn.id, rmEarlier.id, ...Array.from({ length: 498 }, (_, i) => `${DECISION_PREFIX}none-${i}`)];

        const one = await readRmPreviousModels(countingDb, [rmEarlier.id], { year: 2026, month: 11 });
        const oneQueries = queries;
        const many = await readRmPreviousModels(countingDb, manyIds, { year: 2026, month: 11 });

        expect(oneQueries).toBe(1);
        expect(queries).toBe(2);
        expect(one).toEqual(new Map([[rmEarlier.id, "THETA"]]));
        expect(many.size).toBe(500);
        expect(many.get(rmOwn.id)).toBeNull();
        expect(many.get(rmEarlier.id)).toBe("THETA");
        expect(many.get(`${DECISION_PREFIX}none-0`)).toBeNull();
    });
});
