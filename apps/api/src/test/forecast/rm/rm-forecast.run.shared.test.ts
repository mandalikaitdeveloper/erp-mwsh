import { afterEach, beforeEach, describe, test, expect } from "bun:test";
import prisma from "../../../config/prisma.js";
import { fx } from "./rm-item.fixture.js";
import { FORECAST_PERIOD_RANGE_ERROR } from "@erp/shared/forecast/forecast-period";
import {
    processRmRunChunk,
    prepareRmRunCandidates,
    findEligibleRmsForRun,
    runRmForecast,
    resolveEmptyBatchOutcome,
    type ForecastRmSkipReason,
    type RmRunLookupDb,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.run.shared.js";
import type { SelectedRM } from "../../../modules/application/forecast/rm/internal/rm-forecast.types.shared.js";
import type { ForecastAccuracyMetric } from "../../../lib/planning/forecast.engine.js";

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

/** One row of the item select the run reads (RM_ITEM_SELECT): the SKU is the wire `barcode`. */
const itemRow = (id: string) => ({ id, slug: id, sku: id, name: "Kain Katun", is_others: false, unit: null, rm_detail: null });

const anchor = { month: 1, year: 2026 };
const histPeriods = Array.from({ length: 14 }, (_, i) => ({ month: (i % 12) + 1, year: 2025 }));
const monthsRange = [{ month: 1, year: 2026 }];
const metricArgs = (selectionMetric: ForecastAccuracyMetric = "MAE") => ({
    selectionMetric,
    mapeThreshold: null,
});
const PROCESS_RM_ID = "rm-non-uuid-mape";

async function cleanupProcessFixtures() {
    await prisma.rMForecast.deleteMany({ where: { rm_id: PROCESS_RM_ID } });
    await prisma.rMSafetyStock.deleteMany({ where: { rm_id: PROCESS_RM_ID } });
    await fx.rawMaterial.deleteMany({ where: { id: PROCESS_RM_ID } });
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

describe("findEligibleRmsForRun", () => {
    test("global run isolates and skips RM rows that fail SELECT decoding", async () => {
        const db: RmRunLookupDb = {
            item: {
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
                    return [itemRow(id)];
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
            item: {
                findMany: async (args) => {
                    const id = "id" in args.where ? String(args.where.id) : undefined;
                    if (!id || id === "rm-bad") throw new Error("invalid BYTE sequence for encoding UTF8");
                    return [itemRow(id)];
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
            item: { findMany: async () => { throw new Error("invalid byte sequence"); } },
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
            item: { findMany: async () => { throw new Error("must not query"); } },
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
            item: {
                findMany: async () => {
                    throw new Error("Invalid byte sequence");
                },
            },
            // The slug resolves to an item id first (canonical slug, IM21); the decoding failure comes after.
            $queryRaw: (() => Promise.resolve([{ slug: "rm-bad", id: "rm-bad", canonical: true }])) as RmRunLookupDb["$queryRaw"],
        };

        await expect(findEligibleRmsForRun(db, "rm-bad")).rejects.toThrow("Invalid byte sequence");
    });
});

describe("processRmRunChunk", () => {
    test("revalidates deleted_at while holding the RM row lock", async () => {
        await fx.rawMaterial.create({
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
        await fx.rawMaterial.create({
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
