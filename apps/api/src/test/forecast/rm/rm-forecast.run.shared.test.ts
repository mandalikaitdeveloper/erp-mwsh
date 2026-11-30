import { afterAll, afterEach, beforeAll, beforeEach, describe, test, expect } from "bun:test";
import prisma from "../../../config/prisma.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "./forecast-setting.snapshot.js";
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
            // The run reads the FG Forecast mode before the RM selection (BR11).
            forecastSetting: { findUnique: async () => null },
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

    test("selects only non-Others RM in the targeted, global, and per-row fallback reads (BR15)", async () => {
        const wheres: Array<Record<string, unknown>> = [];
        const db: RmRunLookupDb = {
            rawMaterial: {
                findMany: async (args) => {
                    wheres.push(args.where as Record<string, unknown>);
                    if (!("id" in args.where) && !("slug" in args.where)) throw new Error("Invalid byte sequence");
                    return [rm()];
                },
            },
            $queryRaw: ((strings: TemplateStringsArray) => {
                wheres.push({ raw: strings.join("?") });
                return Promise.resolve([{ id: "rm-1" }]);
            }) as unknown as RmRunLookupDb["$queryRaw"],
        };

        await findEligibleRmsForRun(db, "kain-katun");
        await findEligibleRmsForRun(db, undefined);

        const prismaWheres = wheres.filter((where) => !("raw" in where));
        expect(prismaWheres).toHaveLength(3);
        for (const where of prismaWheres) expect(where).toMatchObject({ deleted_at: null, is_others: false });
        const raw = wheres.find((where) => "raw" in where);
        expect(String(raw?.raw)).toContain("is_others = false");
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

    test("an RM that became Others after the selection is skipped in a global chunk and rejected in a targeted chunk (BR15)", async () => {
        await prisma.rawMaterial.create({
            data: {
                id: PROCESS_RM_ID,
                barcode: "RM-NON-UUID-MAPE",
                slug: "rm-non-uuid-mape",
                name: "RM Non UUID MAPE",
                is_others: true,
                updated_by: "rm-run-shared@test.local",
            },
        });
        const chunk = (isTargetedRun: boolean) => prisma.$transaction((tx) => processRmRunChunk({
            tx,
            chunkRmIds: [PROCESS_RM_ID],
            isTargetedRun,
            rowsByRm: new Map(),
            safetyStockSeeds: new Map(),
            existingAdditionalRatios: new Map(),
            monthsRange: [{ month: 1, year: 2026 }],
            startMonth: 1,
            startYear: 2026,
            generatedIn: "2026-01-01",
            actorEmail: "rm-run-shared@test.local",
            fgForecastActive: false,
        }));

        await expect(chunk(true)).rejects.toThrow("RM tidak ditemukan / tidak eligible forecast");
        expect(await chunk(false)).toEqual({ recordCount: 0, rmCount: 0, skippedRmIds: [PROCESS_RM_ID] });
        expect(await prisma.rMForecast.count({ where: { rm_id: PROCESS_RM_ID } })).toBe(0);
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

// Issuance-mode run fixtures (README AC19, AC25, AC33, AC35, AC39; BR8, BR11, BR13).
const RUN_PREFIX = "RMRUN-";
const RUN_ACTOR = "rm-run-usage@test.local";

const setRunMode = (active: boolean) =>
    prisma.forecastSetting.upsert({
        where: { id: 1 },
        create: { id: 1, fg_forecast_active: active },
        update: { fg_forecast_active: active },
    });

const cleanupRunUsage = async (): Promise<void> => {
    const rmIds = (await prisma.rawMaterial.findMany({
        where: { barcode: { startsWith: RUN_PREFIX } },
        select: { id: true },
    })).map(({ id }) => id);
    const fgIds = (await prisma.finishGood.findMany({
        where: { code: { startsWith: RUN_PREFIX } },
        select: { id: true },
    })).map(({ id }) => id);
    await prisma.rMForecast.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rMSafetyStock.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rMIssuance.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rawMaterialForecastParam.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.fGIssuance.deleteMany({ where: { fg_id: { in: fgIds } } });
    await prisma.fGRecipeItem.deleteMany({ where: { fg_id: { in: fgIds } } });
    await prisma.fGRecipe.deleteMany({ where: { fg_id: { in: fgIds } } });
    await prisma.finishGood.deleteMany({ where: { id: { in: fgIds } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { in: rmIds } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "RMRUN_" } } });
};

// `count` consecutive months from `year`/`month`, oldest first.
const monthSeries = (year: number, month: number, count: number): Array<{ year: number; month: number }> =>
    Array.from({ length: count }, (_, i) => {
        const date = new Date(Date.UTC(year, month - 1 + i, 1));
        return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
    });

const seedRunChannel = () =>
    prisma.issuanceChannel.create({ data: { code: "RMRUN_ALL", name: "RMRUN ALL", created_by: RUN_ACTOR } });

const seedRunRm = (key: string, isOthers: boolean) =>
    prisma.rawMaterial.create({
        data: {
            barcode: `${RUN_PREFIX}${key.toUpperCase()}`,
            slug: `rmrun-${key}`,
            name: `RMRUN ${key}`,
            is_others: isOthers,
            updated_by: RUN_ACTOR,
        },
    });

const seedRunRecipe = async (key: string, rmId: string, quantity: number, status: "ACTIVE" | "DISCONTINUE") => {
    const fg = await prisma.finishGood.create({
        data: {
            code: `${RUN_PREFIX}FG-${key}`,
            slug: `rmrun-fg-${key.toLowerCase()}`,
            name: `RMRUN FG ${key}`,
            status,
            updated_by: RUN_ACTOR,
        },
    });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: RUN_ACTOR } });
    await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rmId, quantity, use_size_calc: false } });
    return fg;
};

const issueRunFg = (fgId: string, channelId: number, period: { year: number; month: number }, qty: number) =>
    prisma.fGIssuance.create({ data: { fg_id: fgId, channel_id: channelId, ...period, qty, created_by: RUN_ACTOR } });

const issueRunRm = (rmId: string, channelId: number, period: { year: number; month: number }, qty: number) =>
    prisma.rMIssuance.create({ data: { rm_id: rmId, channel_id: channelId, ...period, qty, created_by: RUN_ACTOR } });

const runRequest = (overrides: { rm_slug?: string; model_used: "AUTO" | "SIMPLE_MOVING_AVERAGE" }) => ({
    start_year: 2026,
    start_month: 11,
    horizon: 1,
    ...overrides,
});

describe("RM run usage follows FG Forecast mode (BR8, BR9, BR11, BR13)", () => {
    // T06: every test sets its own mode. The file restores the mode that was there before the describe.
    let modeBefore: ForecastSettingSnapshot | undefined;
    beforeAll(async () => {
        modeBefore = await snapshotForecastSetting();
    });
    afterAll(async () => {
        if (modeBefore !== undefined) await restoreForecastSetting(modeBefore);
    });
    beforeEach(cleanupRunUsage);
    afterEach(cleanupRunUsage);

    test("inactive: the run plans from the sum of RM Issuance and BOM usage over 14 months (AC19, BR8, BR9)", async () => {
        await setRunMode(false);
        const channel = await seedRunChannel();
        const rm = await seedRunRm("sum", false);
        const fg = await seedRunRecipe("SUM", rm.id, 1, "ACTIVE");
        const bomByMonth = [500, 520, 540, 560, 600, 610, 620, 640, 650, 660, 670, 690, 700, 720];
        const history = monthSeries(2025, 9, 14);
        for (const [i, qty] of bomByMonth.entries()) {
            await issueRunFg(fg.id, channel.id, history[i]!, qty);
        }
        const rmByMonth = [900, 950, 1000, 980, 1020, 1100, 1050, 1080, 1120, 1150];
        for (const [i, qty] of rmByMonth.entries()) {
            await issueRunRm(rm.id, channel.id, history[4 + i]!, qty);
        }

        await runRmForecast(prisma, runRequest({ rm_slug: rm.slug, model_used: "AUTO" }), RUN_ACTOR);

        const forecast = await prisma.rMForecast.findFirst({ where: { rm_id: rm.id, year: 2026, month: 11 } });
        expect(Number(forecast?.base_forecast)).toBe(1901);
        expect(Number(forecast?.final_forecast)).toBe(1901);
        expect(forecast?.model_used).toBe("THETA");
    });

    test("active: the safety stock of the run is Z x MAE and its ratio, and inactive stores 0 (AC39, BR9, BR12)", async () => {
        const channel = await seedRunChannel();
        const rm = await seedRunRm("sma", false);
        await prisma.rawMaterialForecastParam.create({ data: { rm_id: rm.id, z_value: 1.65 } });
        const fg = await seedRunRecipe("SMA", rm.id, 1, "ACTIVE");
        for (const [i, qty] of [10, 10, 10, 11].entries()) {
            await issueRunFg(fg.id, channel.id, monthSeries(2026, 7, 4)[i]!, qty);
        }

        await setRunMode(true);
        await runRmForecast(prisma, runRequest({ rm_slug: rm.slug, model_used: "SIMPLE_MOVING_AVERAGE" }), RUN_ACTOR);
        const active = await prisma.rMSafetyStock.findFirst({ where: { rm_id: rm.id, year: 2026, month: 11 } });
        const activeForecast = await prisma.rMForecast.findFirst({ where: { rm_id: rm.id, year: 2026, month: 11 } });
        expect(Number(activeForecast?.base_forecast)).toBe(10);
        expect(Number(activeForecast?.absolute_error)).toBeCloseTo(0.33, 2);
        expect(Number(active?.safety_stock_quantity)).toBeCloseTo(0.55, 2);
        expect(Number(active?.safety_stock_ratio)).toBeCloseTo(5.5, 2);

        await prisma.rMForecast.deleteMany({ where: { rm_id: rm.id } });
        await prisma.rMSafetyStock.deleteMany({ where: { rm_id: rm.id } });
        await setRunMode(false);
        await runRmForecast(prisma, runRequest({ rm_slug: rm.slug, model_used: "SIMPLE_MOVING_AVERAGE" }), RUN_ACTOR);
        const inactive = await prisma.rMSafetyStock.findFirst({ where: { rm_id: rm.id, year: 2026, month: 11 } });
        expect(Number(inactive?.safety_stock_quantity)).toBe(0);
        expect(Number(inactive?.safety_stock_ratio)).toBe(0);
    });

    test("inactive: an RM with RM Issuance and no BOM usage is planned, not skipped (BR8)", async () => {
        await setRunMode(false);
        const channel = await seedRunChannel();
        const rm = await seedRunRm("iss", false);
        for (const period of monthSeries(2026, 1, 10)) {
            await issueRunRm(rm.id, channel.id, period, 100);
        }

        await runRmForecast(prisma, runRequest({ rm_slug: rm.slug, model_used: "AUTO" }), RUN_ACTOR);

        const forecast = await prisma.rMForecast.findFirst({ where: { rm_id: rm.id, year: 2026, month: 11 } });
        expect(forecast).not.toBeNull();
    });

    test("global run lists an RM with BR8 usage 0 in the anchor month in skipped_rms (AC25, BR13)", async () => {
        await setRunMode(false);
        await seedRunChannel();
        const rm = await seedRunRm("zero", false);

        const result = await runRmForecast(prisma, { ...runRequest({ model_used: "AUTO" }) }, RUN_ACTOR);

        expect(result.skipped_rms).toContain(`${RUN_PREFIX}ZERO`);
    });

    // BR15 replaces the BR11 run rows of an Others RM: no run computes an Others RM, in either mode.
    test("active: a targeted run for an Others RM answers 404 like a missing RM (AC43, BR15)", async () => {
        await setRunMode(true);
        const channel = await seedRunChannel();
        const tape = await seedRunRm("tape", true);
        await issueRunRm(tape.id, channel.id, { year: 2026, month: 10 }, 40);

        await expect(runRmForecast(prisma, runRequest({ rm_slug: tape.slug, model_used: "AUTO" }), RUN_ACTOR))
            .rejects.toMatchObject({ statusCode: 404, message: "RM tidak ditemukan / tidak aktif" });
    });

    test("active: a global run writes no row for an Others RM, with or without an ACTIVE recipe, and does not list it as skipped (AC43, BR15)", async () => {
        await setRunMode(true);
        const channel = await seedRunChannel();
        const tape = await seedRunRm("tape", true);
        await issueRunRm(tape.id, channel.id, { year: 2026, month: 10 }, 40);
        const rec = await seedRunRm("rec", true);
        const fgB = await seedRunRecipe("B", rec.id, 2, "ACTIVE");
        for (const period of monthSeries(2026, 7, 4)) {
            await issueRunFg(fgB.id, channel.id, period, 50);
        }
        const regular = await seedRunRm("reg", false);
        const fgR = await seedRunRecipe("R", regular.id, 1, "ACTIVE");
        for (const period of monthSeries(2026, 7, 4)) {
            await issueRunFg(fgR.id, channel.id, period, 50);
        }

        const result = await runRmForecast(prisma, runRequest({ model_used: "AUTO" }), RUN_ACTOR);

        expect(result.skipped_rms).not.toContain(`${RUN_PREFIX}TAPE`);
        expect(result.skipped_rms).not.toContain(`${RUN_PREFIX}REC`);
        expect(await prisma.rMForecast.count({ where: { rm_id: { in: [tape.id, rec.id] } } })).toBe(0);
        expect(await prisma.rMSafetyStock.count({ where: { rm_id: { in: [tape.id, rec.id] } } })).toBe(0);
        const regularForecast = await prisma.rMForecast.findFirst({ where: { rm_id: regular.id, year: 2026, month: 11 } });
        expect(regularForecast).not.toBeNull();
    });

    test("inactive: a global run writes no row for an Others RM with RM Issuance and does not list it as skipped (AC43, BR15)", async () => {
        await setRunMode(false);
        const channel = await seedRunChannel();
        const tape = await seedRunRm("tape", true);
        await issueRunRm(tape.id, channel.id, { year: 2026, month: 10 }, 40);
        const regular = await seedRunRm("reg", false);
        for (const period of monthSeries(2026, 1, 10)) {
            await issueRunRm(regular.id, channel.id, period, 100);
        }

        const result = await runRmForecast(prisma, runRequest({ model_used: "AUTO" }), RUN_ACTOR);

        expect(result.skipped_rms).not.toContain(`${RUN_PREFIX}TAPE`);
        expect(await prisma.rMForecast.count({ where: { rm_id: tape.id } })).toBe(0);
        expect(await prisma.rMSafetyStock.count({ where: { rm_id: tape.id } })).toBe(0);
        expect(await prisma.rMForecast.count({ where: { rm_id: regular.id, year: 2026, month: 11 } })).toBe(1);
    });

    test("inactive: a targeted run for an Others RM with RM Issuance answers 404 and writes no row (AC43, BR15)", async () => {
        await setRunMode(false);
        const channel = await seedRunChannel();
        const tape = await seedRunRm("tape", true);
        await issueRunRm(tape.id, channel.id, { year: 2026, month: 10 }, 40);

        await expect(runRmForecast(prisma, runRequest({ rm_slug: tape.slug, model_used: "AUTO" }), RUN_ACTOR))
            .rejects.toMatchObject({ statusCode: 404, message: "RM tidak ditemukan / tidak aktif" });
        expect(await prisma.rMForecast.count({ where: { rm_id: tape.id } })).toBe(0);
    });


    test("a FINALIZED RM forecast keeps its values when the run runs again (AC33, BR12)", async () => {
        await setRunMode(false);
        const channel = await seedRunChannel();
        const rm = await seedRunRm("fin", false);
        for (const period of monthSeries(2026, 1, 10)) {
            await issueRunRm(rm.id, channel.id, period, 100);
        }
        await prisma.rMForecast.create({
            data: {
                rm_id: rm.id,
                month: 11,
                year: 2026,
                base_forecast: 555,
                final_forecast: 555,
                status: "FINALIZED",
                forecast_for: new Date(Date.UTC(2026, 10, 1)),
                generated_in: new Date(Date.UTC(2026, 10, 1)),
                is_actionable: true,
                updated_by: RUN_ACTOR,
            },
        });

        await runRmForecast(prisma, runRequest({ rm_slug: rm.slug, model_used: "AUTO" }), RUN_ACTOR);

        const forecast = await prisma.rMForecast.findFirst({ where: { rm_id: rm.id, year: 2026, month: 11 } });
        expect(Number(forecast?.base_forecast)).toBe(555);
        expect(forecast?.status).toBe("FINALIZED");
    });
});
