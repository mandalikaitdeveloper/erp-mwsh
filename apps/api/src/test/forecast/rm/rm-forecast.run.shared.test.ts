import { afterAll, afterEach, beforeAll, beforeEach, describe, test, expect } from "bun:test";
import type { RmForecastModelDecision } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "./forecast-setting.snapshot.js";
import { FORECAST_PERIOD_RANGE_ERROR } from "@erp/shared/forecast/forecast-period";
import {
    processRmRunChunk,
    prepareRmRunCandidates,
    findEligibleItemsForRun,
    readRmPreviousModels,
    runRmForecast,
    resolveEmptyBatchOutcome,
    buildRmRunSuccessMessage,
    type ForecastRmSkipReason,
    type RmRunLookupDb,
    type RunForecastRmRequest,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.run.shared.js";
import type { PlannedItem } from "../../../modules/application/forecast/rm/internal/rm-planning.item-scope.shared.js";
import {
    CONCRETE_MODELS,
    runForecastEngine,
    type ConcreteForecastModel,
} from "../../../lib/planning/forecast.engine.js";
import { ITEM_PLANNING_ACTOR, itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// RM engine on items (S3b-2, docs/modules/forecast/rm-items BR22–BR27, AC27–AC31). Every row of the suite carries one prefix.
const PREFIX = "S3B2E-";
const ACTOR = "rm-run-shared@test.local";
const fixture = itemPlanningFixture(PREFIX);

const plannedItem = (overrides: Partial<PlannedItem> = {}): PlannedItem => ({
    id: "item-1",
    sku: "SKU-001",
    name: "Kain Katun",
    type: "RM",
    is_others: false,
    plan_purchase: false,
    ...overrides,
});

const anchor = { month: 1, year: 2026 };
const histPeriods = Array.from({ length: 14 }, (_, i) => ({ month: (i % 12) + 1, year: 2025 }));
const monthsRange = [{ month: 1, year: 2026 }];
const baseArgs = {
    mapeThreshold: null,
    switchMargin: 2,
    previousModels: new Map<string, ConcreteForecastModel | null>(),
};

let settingBefore: ForecastSettingSnapshot | undefined;
beforeAll(async () => {
    settingBefore = await snapshotForecastSetting();
});
afterAll(async () => {
    if (settingBefore !== undefined) await restoreForecastSetting(settingBefore);
});

describe("prepareRmRunCandidates — eligibility & skip reasons", () => {
    test("skips an item with no anchor-month usage and lists its SKU (NO_ANCHOR_ISSUANCE)", () => {
        const { batch, skippedSkus, skippedReasons } = prepareRmRunCandidates({
            ...baseArgs,
            items: [plannedItem()],
            isTargetedRun: false,
            anchor,
            histPeriods,
            monthsRange,
            horizon: 1,
            modelUsed: "AUTO",
            issuanceMap: new Map(),
            stockMap: new Map(),
            leadTimeMap: new Map([["item-1", 14]]),
            zValueMap: new Map(),
        });
        expect(batch).toHaveLength(0);
        expect(skippedSkus).toEqual(["SKU-001"]);
        expect(skippedReasons.get("SKU-001")).toBe("NO_ANCHOR_ISSUANCE");
    });

    test("runs an item with no preferred-supplier lead time", () => {
        const { batch, ssSeed, skippedSkus } = prepareRmRunCandidates({
            ...baseArgs,
            items: [plannedItem()],
            isTargetedRun: false,
            anchor,
            histPeriods,
            monthsRange,
            horizon: 1,
            modelUsed: "AUTO",
            issuanceMap: new Map([["item-1|2026|1", 100]]),
            stockMap: new Map(),
            leadTimeMap: new Map(),
            zValueMap: new Map(),
        });
        expect(batch).toHaveLength(1);
        expect(skippedSkus).toEqual([]);
        expect(ssSeed.get("item-1")?.lead_time_used).toBeNull();
    });

    test("includes an item with anchor usage, a lead time, and live stock", () => {
        const { batch, ssSeed, skippedSkus } = prepareRmRunCandidates({
            ...baseArgs,
            items: [plannedItem()],
            isTargetedRun: false,
            anchor,
            histPeriods,
            monthsRange,
            horizon: 1,
            modelUsed: "AUTO",
            issuanceMap: new Map([["item-1|2026|1", 100], ["item-1|2025|12", 90], ["item-1|2025|11", 80]]),
            stockMap: new Map([["item-1", 50]]),
            leadTimeMap: new Map([["item-1", 14]]),
            zValueMap: new Map([["item-1", 1.8]]),
        });
        expect(skippedSkus).toEqual([]);
        expect(batch).toHaveLength(1);
        expect(batch[0]!.item_id).toBe("item-1");
        expect(batch[0]!.current_stock).toBe(50);
        expect(ssSeed.get("item-1")?.lead_time_used).toBe(14);
    });

    test("BR25: the z value of the parameter row, 1.65 without a row", () => {
        const args = {
            ...baseArgs,
            items: [plannedItem()],
            isTargetedRun: false,
            anchor,
            histPeriods,
            monthsRange,
            horizon: 1,
            modelUsed: "AUTO" as const,
            issuanceMap: new Map([["item-1|2026|1", 100], ["item-1|2025|12", 90]]),
            stockMap: new Map<string, number>(),
            leadTimeMap: new Map<string, number>(),
        };
        const withRow = prepareRmRunCandidates({ ...args, zValueMap: new Map([["item-1", 1.8]]) });
        const withoutRow = prepareRmRunCandidates({ ...args, zValueMap: new Map() });
        expect(withRow.ssSeed.get("item-1")!.z_value).toBe(1.8);
        expect(withoutRow.ssSeed.get("item-1")!.z_value).toBe(1.65);
    });

    test("the RM engine plans no safety stock quantity or ratio, with a lead time and a z value", () => {
        const { ssSeed, batch } = prepareRmRunCandidates({
            ...baseArgs,
            items: [plannedItem()],
            isTargetedRun: false,
            anchor,
            histPeriods,
            monthsRange,
            horizon: 1,
            modelUsed: "AUTO",
            issuanceMap: new Map([["item-1|2026|1", 100], ["item-1|2025|12", 100], ["item-1|2025|11", 100]]),
            stockMap: new Map(),
            leadTimeMap: new Map([["item-1", 60]]),
            zValueMap: new Map([["item-1", 1.8]]),
        });
        expect(ssSeed.get("item-1")!.ss_qty).toBe(0);
        expect(ssSeed.get("item-1")!.ss_ratio).toBe(0);
        expect(ssSeed.get("item-1")!.z_value).toBe(1.8);
        expect(batch[0]!.mape !== null && Number.isFinite(batch[0]!.mape)).toBe(true);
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
        rmModeHistPeriods.map((period, k) => [`item-1|${period.year}|${period.month}`, historyBefore(2026, 1)[k]!]),
    );
    const modeArgs = {
        items: [plannedItem()],
        isTargetedRun: false,
        anchor: { month: 12, year: 2025 },
        histPeriods: rmModeHistPeriods,
        monthsRange: [{ month: 1, year: 2026 }],
        horizon: 1,
        mapeThreshold: null,
        switchMargin: 2,
        issuanceMap: usageMap,
        stockMap: new Map<string, number>(),
        leadTimeMap: new Map<string, number>(),
        zValueMap: new Map<string, number>(),
    };

    test("Auto scores 6 points against the previous model and returns its decision", () => {
        const prepared = prepareRmRunCandidates({ ...modeArgs, modelUsed: "AUTO", previousModels: new Map([["item-1", "THETA"]]) });

        const expected = runForecastEngine("AUTO", historyBefore(2026, 1), 1, {
            selectionMetric: "MAPE",
            mapeThreshold: null,
            metricMode: "ROLLING",
            scoringWindow: 6,
            incumbent: { previousModel: "THETA", margin: 2, threshold: null },
        });
        expect(prepared.decisions.get("item-1")).toEqual(expected.decision!);
        expect(prepared.batch[0]!.model_used).toBe(expected.decision!.chosenModel);
        expect(prepared.batch[0]!.mape).toBe(expected.decision!.chosenMape);
    });

    test("a manual model gets a MANUAL decision without previous MAPE and best model", () => {
        const prepared = prepareRmRunCandidates({ ...modeArgs, modelUsed: "THETA", previousModels: new Map([["item-1", "ETS"]]) });

        const sixPointMape = runForecastEngine("THETA", historyBefore(2026, 1), 1, {
            selectionMetric: "MAPE",
            mapeThreshold: null,
            metricMode: "ROLLING",
            scoringWindow: 6,
        }).mape;
        expect(prepared.decisions.get("item-1")).toEqual({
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
});

const corruptError = (): Error => new Error("Invalid byte sequence");

// The fallback runs two raw reads: the planned ids, then the SKU of each skipped id (an Error rejects the second read).
const skuAwareQueryRaw = (
    idRows: Array<{ id: string }>,
    skuRows: Array<{ id: string; sku: string }> | Error,
): RmRunLookupDb["$queryRaw"] => {
    let call = 0;
    return (() => {
        call += 1;
        if (call === 1) return Promise.resolve(idRows);
        return skuRows instanceof Error ? Promise.reject(skuRows) : Promise.resolve(skuRows);
    }) as unknown as RmRunLookupDb["$queryRaw"];
};
const inactiveSetting = {
    use_lead_time: false,
    fg_forecast_active: false,
    auto_mape_threshold: null,
    auto_switch_margin: 2,
};

describe("findEligibleItemsForRun", () => {
    test("global run isolates and skips item rows that fail SELECT decoding", async () => {
        const db: RmRunLookupDb = {
            item: {
                findMany: async (args) => {
                    // The fallback reads the ids in batches (D09): `id: { in: [...] }`.
                    const ids = "id" in args.where ? (args.where.id as { in: string[] }).in : undefined;
                    if (!ids || ids.includes("item-bad")) throw corruptError();
                    return ids.map((id) => plannedItem({ id, sku: id }));
                },
            },
            $queryRaw: skuAwareQueryRaw([{ id: "item-good" }, { id: "item-bad" }], [{ id: "item-bad", sku: "SKU-BAD" }]),
        };

        const result = await findEligibleItemsForRun(db, undefined);

        expect(result.items.map((item) => item.id)).toEqual(["item-good"]);
        expect(result.skippedItemIds).toEqual(["item-bad"]);
        // BR22, T9: the response lists the SKU of the skipped item, never its id.
        expect(result.skippedSkus).toEqual(["SKU-BAD"]);
        expect(result.unreadableSkippedCount).toBe(0);
    });

    test("counts a skipped item whose SKU cannot be read, and never lists its id", async () => {
        const db: RmRunLookupDb = {
            item: {
                findMany: async (args) => {
                    const ids = "id" in args.where ? (args.where.id as { in: string[] }).in : undefined;
                    if (!ids || ids.includes("item-bad")) throw corruptError();
                    return ids.map((id) => plannedItem({ id, sku: id }));
                },
            },
            $queryRaw: skuAwareQueryRaw([{ id: "item-good" }, { id: "item-bad" }], new Error("Invalid byte sequence")),
        };

        const result = await findEligibleItemsForRun(db, undefined);

        expect(result.skippedItemIds).toEqual(["item-bad"]);
        expect(result.skippedSkus).toEqual([]);
        expect(result.unreadableSkippedCount).toBe(1);
    });

    test("matches invalid-byte decoding errors without case sensitivity", async () => {
        const db: RmRunLookupDb = {
            item: {
                findMany: async (args) => {
                    const ids = "id" in args.where ? (args.where.id as { in: string[] }).in : undefined;
                    if (!ids || ids.includes("item-bad")) throw new Error("invalid BYTE sequence for encoding UTF8");
                    return ids.map((id) => plannedItem({ id, sku: id }));
                },
            },
            $queryRaw: (() => Promise.resolve([{ id: "item-good" }, { id: "item-bad" }])) as RmRunLookupDb["$queryRaw"],
        };

        const result = await findEligibleItemsForRun(db, undefined);

        expect(result.items.map((item) => item.id)).toEqual(["item-good"]);
        expect(result.skippedItemIds).toEqual(["item-bad"]);
    });

    test("global run returns a skipped result when every item row is corrupt", async () => {
        const db = {
            forecastSetting: { findUnique: async () => inactiveSetting },
            item: { findMany: async () => { throw corruptError(); } },
            $queryRaw: skuAwareQueryRaw([{ id: "item-corrupt" }], [{ id: "item-corrupt", sku: "SKU-CORRUPT" }]),
        };

        const result = await runRmForecast(db as never, { start_month: 1, start_year: 2026, horizon: 1, model_used: "AUTO" }, ACTOR);

        expect(result).toMatchObject({
            processed_rm_count: 0,
            processed_record_count: 0,
            skipped_rm_count: 1,
            skipped_items: ["SKU-CORRUPT"],
        });
    });

    test("BR22: the success message counts the skipped items whose SKU cannot be read, and only then", () => {
        expect(buildRmRunSuccessMessage(12, 1)).toBe(
            "Forecast RM berhasil disimpan: 12 record. 1 item dilewati karena SKU tidak terbaca.",
        );
        expect(buildRmRunSuccessMessage(12, 0)).toBe("Forecast RM berhasil disimpan: 12 record.");
    });

    test("rejects a run whose last period passes year 2100 before any query", async () => {
        const db = {
            item: { findMany: async () => { throw new Error("must not query"); } },
            $queryRaw: async () => { throw new Error("must not query"); },
        };

        await expect(runRmForecast(
            db as never,
            { start_month: 12, start_year: 2100, horizon: 12, model_used: "AUTO" },
            ACTOR,
        )).rejects.toThrow(FORECAST_PERIOD_RANGE_ERROR);
    });

    test("BR22, BR26 (S12c-1 T8c): reads an Others FG item with the flag but no Others RM item, in the targeted, global, and per-row fallback reads", async () => {
        const wheres: Array<Record<string, unknown>> = [];
        const db: RmRunLookupDb = {
            item: {
                findMany: async (args) => {
                    wheres.push(args.where as Record<string, unknown>);
                    if (!("id" in args.where)) throw corruptError();
                    return [plannedItem()];
                },
            },
            $queryRaw: ((strings: TemplateStringsArray) => {
                wheres.push({ raw: strings.join("?") });
                return Promise.resolve([{ id: "item-1" }]);
            }) as unknown as RmRunLookupDb["$queryRaw"],
        };

        await findEligibleItemsForRun(db, "item-1");
        await findEligibleItemsForRun(db, undefined);

        const prismaWheres = wheres.filter((where) => !("raw" in where));
        expect(prismaWheres).toHaveLength(3);
        for (const where of prismaWheres) {
            expect(where).toMatchObject({
                deleted_at: null,
                OR: [{ type: "RM", is_others: false }, { type: "FG", plan_purchase: true }],
            });
            expect(where).not.toHaveProperty("is_others");
        }
        const raw = String(wheres.find((where) => "raw" in where)?.raw);
        expect(raw).toContain("type = 'RM' AND is_others = false");
        expect(raw).toContain("type = 'FG' AND plan_purchase = true");
        expect(raw).not.toMatch(/deleted_at IS NULL AND is_others = false/);
    });

    test("targeted run does not swallow SELECT decoding failures", async () => {
        const db: RmRunLookupDb = {
            item: { findMany: async () => { throw corruptError(); } },
            $queryRaw: (() => Promise.resolve([])) as RmRunLookupDb["$queryRaw"],
        };

        await expect(findEligibleItemsForRun(db, "item-bad")).rejects.toThrow("Invalid byte sequence");
    });
});

const chunkArgs = (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0], itemId: string, isTargetedRun: boolean) => ({
    tx,
    chunkItemIds: [itemId],
    isTargetedRun,
    rowsByItem: new Map(),
    safetyStockSeeds: new Map(),
    existingAdditionalRatios: new Map(),
    monthsRange: [{ month: 1, year: 2026 }],
    startMonth: 1,
    startYear: 2026,
    generatedIn: "2026-01-01",
    actorEmail: ACTOR,
});

describe("processRmRunChunk", () => {
    // A chunk reads the mode first (S22, D14): these tests need FG Forecast inactive.
    beforeEach(async () => {
        await fixture.cleanup();
        await setRunSettings({ fg_forecast_active: false });
    });
    afterEach(() => fixture.cleanup());

    test("revalidates deleted_at while holding the item row lock", async () => {
        const item = await fixture.createRm({ sku: `${PREFIX}DEL` });
        await prisma.item.update({ where: { id: item.id }, data: { deleted_at: new Date() } });

        await expect(prisma.$transaction((tx) => processRmRunChunk(chunkArgs(tx, item.id, true))))
            .rejects.toThrow("Item tidak ditemukan / tidak eligible forecast");
    });

    test("an item that became Others after the selection is skipped in a global chunk and rejected in a targeted chunk (BR26)", async () => {
        const item = await fixture.createRm({ sku: `${PREFIX}OTH` });
        await prisma.item.update({ where: { id: item.id }, data: { is_others: true } });

        await expect(prisma.$transaction((tx) => processRmRunChunk(chunkArgs(tx, item.id, true))))
            .rejects.toThrow("Item tidak ditemukan / tidak eligible forecast");
        expect(await prisma.$transaction((tx) => processRmRunChunk(chunkArgs(tx, item.id, false))))
            .toEqual({ recordCount: 0, itemCount: 0, skippedItemIds: [item.id] });
        expect(await prisma.rMForecast.count({ where: { item_id: item.id } })).toBe(0);
    });

    test("an Others FG item with the flag stays in a global and a targeted chunk; one that lost the flag is skipped (BR26, S12c-1 T8c)", async () => {
        const flagged = await fixture.createFg({ sku: `${PREFIX}OFG`, planPurchase: true, isOthers: true });
        const unflagged = await fixture.createFg({ sku: `${PREFIX}OFN`, planPurchase: false, isOthers: true });

        // The chunk has no computed rows, so itemCount stays 0; only the skip list shows the scope recheck.
        expect((await prisma.$transaction((tx) => processRmRunChunk(chunkArgs(tx, flagged.id, false)))).skippedItemIds)
            .toEqual([]);
        await expect(prisma.$transaction((tx) => processRmRunChunk(chunkArgs(tx, flagged.id, true)))).resolves.toMatchObject({ skippedItemIds: [] });
        await expect(prisma.$transaction((tx) => processRmRunChunk(chunkArgs(tx, unflagged.id, true))))
            .rejects.toThrow("Item tidak ditemukan / tidak eligible forecast");
        expect((await prisma.$transaction((tx) => processRmRunChunk(chunkArgs(tx, unflagged.id, false)))).skippedItemIds)
            .toEqual([unflagged.id]);
    });

    test("persists forecast MAPE and safety stock values keyed by item with its item type", async () => {
        const item = await fixture.createRm({ sku: `${PREFIX}PER` });

        await prisma.$transaction(async (tx) => {
            const result = await processRmRunChunk({
                ...chunkArgs(tx, item.id, true),
                rowsByItem: new Map([[item.id, [{
                    item_id: item.id,
                    month: 1,
                    year: 2026,
                    base_forecast: 120,
                    trend: "UP" as const,
                    model_used: "LINEAR_REGRESSION" as const,
                    system_ratio: 20,
                    is_actionable: true,
                    absolute_error: 7,
                    mape: 12.3456,
                    current_stock: 10,
                }]]]),
                safetyStockSeeds: new Map([[item.id, {
                    item_id: item.id,
                    mae: 7,
                    ss_qty: 20,
                    ss_ratio: 5,
                    z_value: 1.65,
                    lead_time_used: 14,
                    total_forecast: 120,
                    avg_forecast: 120,
                }]]),
            });
            expect(result.recordCount).toBe(1);
            expect(result.itemCount).toBe(1);
            expect(result.skippedItemIds).toEqual([]);
        });

        const forecast = await prisma.rMForecast.findUniqueOrThrow({ where: { item_id_month_year: { item_id: item.id, month: 1, year: 2026 } } });
        const safetyStock = await prisma.rMSafetyStock.findUniqueOrThrow({ where: { item_id_month_year: { item_id: item.id, month: 1, year: 2026 } } });
        expect(forecast.item_type).toBe("RM");
        expect(forecast.rm_id).toBeNull();
        expect(Number(forecast.mape)).toBe(12.3456);
        expect(Number(forecast.need_produce)).toBeGreaterThan(0);
        expect(safetyStock.item_type).toBe("RM");
        expect(Number(safetyStock.mean_absolute_error)).toBe(7);
        expect(Number(safetyStock.safety_stock_quantity)).toBe(20);
        expect(Number(safetyStock.safety_stock_ratio)).toBe(5);
        expect(Number(safetyStock.need_produce)).toBe(Number(forecast.need_produce));
    });

    test("S22, D14: FG Forecast turns active after chunk 1 commits: chunk 2 writes nothing and answers 409, chunk 1 rows stay", async () => {
        const first = await fixture.createRm({ sku: `${PREFIX}FL1` });
        const second = await fixture.createRm({ sku: `${PREFIX}FL2` });
        const rowOf = (itemId: string) => ({
            item_id: itemId,
            month: 1,
            year: 2026,
            base_forecast: 50,
            trend: "UP" as const,
            model_used: "LINEAR_REGRESSION" as const,
            system_ratio: 10,
            is_actionable: true,
            absolute_error: 1,
            mape: 5,
            current_stock: 0,
        });
        const seedOf = (itemId: string) => ({
            item_id: itemId, mae: 1, ss_qty: 0, ss_ratio: 0, z_value: 1.65, lead_time_used: null, total_forecast: 50, avg_forecast: 50,
        });
        const chunkFor = (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0], itemId: string) => ({
            ...chunkArgs(tx, itemId, false),
            rowsByItem: new Map([[itemId, [rowOf(itemId)]]]),
            safetyStockSeeds: new Map([[itemId, seedOf(itemId)]]),
        });
        const snapshot = await snapshotForecastSetting();
        try {
            await setRunSettings({ fg_forecast_active: false });
            const firstResult = await prisma.$transaction((tx) => processRmRunChunk(chunkFor(tx, first.id)));
            expect(firstResult.recordCount).toBe(1);

            await setRunSettings({ fg_forecast_active: true });
            await expect(prisma.$transaction((tx) => processRmRunChunk(chunkFor(tx, second.id))))
                .rejects.toMatchObject({ statusCode: 409, code: "RM_RUN_FG_FORECAST_ACTIVE" });

            expect(await prisma.rMForecast.count({ where: { item_id: first.id } })).toBe(1);
            expect(await prisma.rMForecast.count({ where: { item_id: second.id } })).toBe(0);
            expect(await prisma.rMSafetyStock.count({ where: { item_id: second.id } })).toBe(0);
        } finally {
            await restoreForecastSetting(snapshot);
        }
    });
});

describe("resolveEmptyBatchOutcome", () => {
    const skippedFor = (reason: ForecastRmSkipReason, skus: string[]) => new Map(skus.map((sku) => [sku, reason]));

    test("bulk run: returns a zero-processed success result when every item lacks anchor usage", () => {
        const result = resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedSkus: ["RM-001", "RM-002"],
            skippedReasons: skippedFor("NO_ANCHOR_ISSUANCE", ["RM-001", "RM-002"]),
            anchor,
        });
        expect(result).toMatchObject({ processed_rm_count: 0, processed_record_count: 0, skipped_rm_count: 2, skipped_items: ["RM-001", "RM-002"] });
    });

    test("bulk run: names no skip count when no candidate exists and nothing was skipped", () => {
        const result = resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedSkus: [],
            skippedReasons: new Map(),
            anchor,
        });
        expect(result).toEqual({
            message: "Tidak ada RM yang direncanakan untuk di-run.",
            processed_rm_count: 0,
            processed_record_count: 0,
            skipped_rm_count: 0,
            skipped_items: [],
        });
    });

    test("bulk run: returns a zero-processed success result when every item has ratio out of range", () => {
        const result = resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedSkus: ["RM-001"],
            skippedReasons: skippedFor("SYSTEM_RATIO_OUT_OF_RANGE", ["RM-001"]),
            anchor,
        });
        expect(result.skipped_rm_count).toBe(1);
        expect(result.message).toContain("system ratio");
    });

    test("targeted run: throws when the single requested item lacks anchor usage", () => {
        expect(() => resolveEmptyBatchOutcome({
            isTargetedRun: true,
            skippedSkus: ["RM-001"],
            skippedReasons: skippedFor("NO_ANCHOR_ISSUANCE", ["RM-001"]),
            anchor,
        })).toThrow("Tidak ada pemakaian");
    });

    test("bulk run: counts each skip reason when the reasons are mixed", () => {
        const result = resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedSkus: ["RM-001", "RM-002"],
            skippedReasons: new Map<string, ForecastRmSkipReason>([["RM-001", "NO_ANCHOR_ISSUANCE"], ["RM-002", "SYSTEM_RATIO_OUT_OF_RANGE"]]),
            anchor,
        });
        expect(result.message).toContain("1 RM tanpa pemakaian");
        expect(result.message).toContain("1 RM dengan system ratio");
    });

    test("targeted run: throws when the single requested item has ratio out of range", () => {
        expect(() => resolveEmptyBatchOutcome({
            isTargetedRun: true,
            skippedSkus: ["RM-001"],
            skippedReasons: skippedFor("SYSTEM_RATIO_OUT_OF_RANGE", ["RM-001"]),
            anchor,
        })).toThrow("system ratio di luar batas");
    });

    // Q3: the cause named in an empty-batch message must be a real cause.
    test("bulk run: names only the unreadable SKU count when every eligible row is corrupt and no SKU is readable", () => {
        const result = resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedSkus: [],
            skippedReasons: new Map(),
            anchor,
            unreadableSkippedCount: 3,
        });
        expect(result.message).toContain("3 item dilewati karena SKU tidak terbaca");
        expect(result.message).not.toContain("Semua RM dilewati");
        expect(result.message).not.toContain("system ratio");
        expect(result.message).not.toMatch(/\b0 RM/);
        expect(result).toMatchObject({ processed_rm_count: 0, processed_record_count: 0, skipped_rm_count: 3, skipped_items: [] });
    });

    test("bulk run: names corrupt items with a readable SKU as unreadable data, not as a ratio or usage cause", () => {
        const result = resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedSkus: ["RM-001", "RM-002"],
            skippedReasons: new Map(),
            anchor,
        });
        expect(result.message).toContain("2 RM dilewati karena data item tidak terbaca");
        expect(result.message).not.toContain("Semua RM dilewati");
        expect(result.message).not.toContain("tanpa pemakaian");
        expect(result.message).not.toContain("system ratio");
        expect(result.message).not.toMatch(/\b0 RM/);
        expect(result).toMatchObject({ skipped_rm_count: 2, skipped_items: ["RM-001", "RM-002"] });
    });

    test("bulk run: lists each real cause when a ratio skip and an unreadable SKU come together", () => {
        const result = resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedSkus: ["RM-001"],
            skippedReasons: skippedFor("SYSTEM_RATIO_OUT_OF_RANGE", ["RM-001"]),
            anchor,
            unreadableSkippedCount: 2,
        });
        expect(result.message).toContain("1 RM dengan system ratio di luar batas");
        expect(result.message).toContain("2 item dilewati karena SKU tidak terbaca");
        expect(result.message).not.toContain("Semua RM dilewati");
        expect(result.message).not.toMatch(/\b0 RM/);
        expect(result.skipped_rm_count).toBe(3);
    });

    test("targeted run: still throws a BadRequestError that names the unreadable cause", () => {
        expect(() => resolveEmptyBatchOutcome({
            isTargetedRun: true,
            skippedSkus: [],
            skippedReasons: new Map(),
            anchor,
            unreadableSkippedCount: 1,
        })).toThrow("1 item dilewati karena SKU tidak terbaca");
    });
});

// ---- Database suites ----

const CHANNEL_CODE = "S3B2E_CH_1";
let channelId = 0;

type Period = { year: number; month: number };

const setRunSettings = (data: { fg_forecast_active?: boolean; auto_switch_margin?: number; auto_mape_threshold?: number | null }) =>
    prisma.forecastSetting.upsert({
        where: { id: 1 },
        create: { id: 1, fg_forecast_active: false, ...data },
        update: data,
    });

async function setupSuite(): Promise<void> {
    await fixture.cleanup();
    await prisma.rawMaterial.deleteMany({ where: { id: { startsWith: PREFIX } } });
    const channel = await prisma.issuanceChannel.upsert({
        where: { code: CHANNEL_CODE },
        create: { code: CHANNEL_CODE, name: "S3B2E channel", created_by: ITEM_PLANNING_ACTOR },
        update: {},
        select: { id: true },
    });
    channelId = channel.id;
    await setRunSettings({ fg_forecast_active: false, auto_switch_margin: 2, auto_mape_threshold: null });
}

async function teardownSuite(): Promise<void> {
    await fixture.cleanup();
    await prisma.rMForecast.deleteMany({ where: { rm_id: { startsWith: PREFIX } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { startsWith: PREFIX } } });
}

const issue = (itemId: string, itemType: "FG" | "RM", period: Period, qty: number) =>
    prisma.itemIssuance.create({
        data: { item_id: itemId, item_type: itemType, channel_id: channelId, ...period, qty, created_by: ITEM_PLANNING_ACTOR },
    });

/** `count` consecutive months from `year`/`month`, oldest first. */
const monthSeries = (year: number, month: number, count: number): Period[] =>
    Array.from({ length: count }, (_, i) => {
        const date = new Date(Date.UTC(year, month - 1 + i, 1));
        return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
    });

const runItem = (itemId: string | undefined, year: number, month: number, modelUsed: RunForecastRmRequest["model_used"] = "AUTO") =>
    runRmForecast(
        prisma,
        { ...(itemId ? { item_id: itemId } : {}), start_year: year, start_month: month, horizon: 1, model_used: modelUsed },
        ACTOR,
    );

const forecastOf = (itemId: string, year: number, month: number) =>
    prisma.rMForecast.findUnique({ where: { item_id_month_year: { item_id: itemId, month, year } } });

const decisionOf = (itemId: string, year: number, month: number) =>
    prisma.rmForecastModelDecision.findUnique({ where: { item_id_year_month: { item_id: itemId, year, month } } });

describe("runRmForecast on items (BR22–BR27)", () => {
    beforeEach(setupSuite);
    afterEach(teardownSuite);

    test("AC27: an RM item run forecasts from its issuance of every channel plus the FG issuance times the recipe line", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const fgA = await fixture.createFg({ sku: `${PREFIX}FGA` });
        await fixture.setRecipe(fgA.id, [{ componentId: r1.id, quantity: 2 }]);
        const other = await prisma.issuanceChannel.upsert({
            where: { code: "S3B2E_CH_2" },
            create: { code: "S3B2E_CH_2", name: "S3B2E channel 2", created_by: ITEM_PLANNING_ACTOR },
            update: {},
            select: { id: true },
        });
        for (const period of monthSeries(2026, 8, 4)) {
            await issue(r1.id, "RM", period, 40);
            await prisma.itemIssuance.create({
                data: { item_id: r1.id, item_type: "RM", channel_id: other.id, ...period, qty: 10, created_by: ITEM_PLANNING_ACTOR },
            });
            await issue(fgA.id, "FG", period, 20);
        }

        const result = await runItem(r1.id, 2026, 12, "SIMPLE_MOVING_AVERAGE");

        // Usage per month = 40 + 10 + 20 × 2 = 90, so the moving average is 90.
        expect(result.processed_record_count).toBe(1);
        const row = await forecastOf(r1.id, 2026, 12);
        expect(Number(row?.base_forecast)).toBe(90);
        expect(row?.item_type).toBe("RM");
        expect(row?.rm_id).toBeNull();
    });

    test("AC28: a flagged FG item run forecasts from its own issuance plus its usage as a component", async () => {
        const fgC = await fixture.createFg({ sku: `${PREFIX}FGC`, planPurchase: true });
        const fgD = await fixture.createFg({ sku: `${PREFIX}FGD` });
        await fixture.setRecipe(fgD.id, [{ componentId: fgC.id, quantity: 1 }]);
        for (const period of monthSeries(2026, 8, 4)) {
            await issue(fgC.id, "FG", period, 15);
            await issue(fgD.id, "FG", period, 5);
        }

        await runItem(undefined, 2026, 12, "SIMPLE_MOVING_AVERAGE");

        const row = await forecastOf(fgC.id, 2026, 12);
        expect(Number(row?.base_forecast)).toBe(20);
        expect(row?.item_type).toBe("FG");
    });

    test("AC30, BR26: an Others item gets no computed row and is not listed as skipped; a targeted run answers 404", async () => {
        const o1 = await fixture.createRm({ sku: `${PREFIX}O1` });
        await prisma.item.update({ where: { id: o1.id }, data: { is_others: true } });
        const regular = await fixture.createRm({ sku: `${PREFIX}REG` });
        for (const period of monthSeries(2026, 8, 4)) {
            await issue(o1.id, "RM", period, 40);
            await issue(regular.id, "RM", period, 40);
        }

        const result = await runItem(undefined, 2026, 12, "SIMPLE_MOVING_AVERAGE");

        expect(result.skipped_items).not.toContain(o1.sku);
        expect(await prisma.rMForecast.count({ where: { item_id: o1.id } })).toBe(0);
        expect(await prisma.rMSafetyStock.count({ where: { item_id: o1.id } })).toBe(0);
        expect(await prisma.rMForecast.count({ where: { item_id: regular.id, year: 2026, month: 12 } })).toBe(1);
        await expect(runItem(o1.id, 2026, 12)).rejects.toMatchObject({ statusCode: 404, message: "Item tidak ditemukan / tidak aktif" });
    });

    test("BR26 (S12c-1 T8c): the run plans an Others FG item with the flag from its need; its FG Forecast stays by hand; an Others RM item is still skipped", async () => {
        const fgO = await fixture.createFg({ sku: `${PREFIX}OFP`, planPurchase: true, isOthers: true });
        const rmO = await fixture.createRm({ sku: `${PREFIX}ORM` });
        await prisma.item.update({ where: { id: rmO.id }, data: { is_others: true } });
        for (const period of monthSeries(2026, 8, 4)) {
            await issue(fgO.id, "FG", period, 15);
            await issue(rmO.id, "RM", period, 40);
        }

        // t1-F1: an FG Forecast row of the Others FG item that the user keeps by hand. Neither run may change it.
        const handRow = await prisma.forecast.create({
            data: {
                item_id: fgO.id, item_type: "FG", month: 12, year: 2026, base_forecast: 321, final_forecast: 123,
                forecast_for: new Date(Date.UTC(2026, 11, 1)), generated_in: new Date(Date.UTC(2026, 11, 1)), updated_by: ACTOR,
            },
        });
        const handValues = () => prisma.forecast.findUniqueOrThrow({ where: { id: handRow.id } })
            .then((row) => ({ base: Number(row.base_forecast), final: Number(row.final_forecast), status: row.status, updated_at: row.updated_at.getTime() }));
        const before = await handValues();

        const result = await runItem(undefined, 2026, 12, "SIMPLE_MOVING_AVERAGE");

        expect(result.skipped_items).not.toContain(rmO.sku);
        const row = await forecastOf(fgO.id, 2026, 12);
        expect(Number(row?.base_forecast)).toBe(15);
        expect(row?.item_type).toBe("FG");
        expect(await prisma.rMForecast.count({ where: { item_id: rmO.id } })).toBe(0);
        expect(await prisma.forecast.count({ where: { item_id: fgO.id } })).toBe(1);
        expect(await handValues()).toEqual(before);
        const targeted = await runItem(fgO.id, 2026, 12, "SIMPLE_MOVING_AVERAGE");
        expect(targeted.processed_record_count).toBe(1);
        expect(await handValues()).toEqual(before);
        await expect(runItem(rmO.id, 2026, 12)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("AC31, BR27: a FINALIZED item row keeps its values when the run runs again", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}FIN` });
        for (const period of monthSeries(2026, 9, 4)) await issue(r1.id, "RM", period, 100);
        await prisma.rMForecast.create({
            data: {
                item_id: r1.id,
                item_type: "RM",
                month: 1,
                year: 2027,
                base_forecast: 555,
                final_forecast: 555,
                status: "FINALIZED",
                forecast_for: new Date(Date.UTC(2027, 0, 1)),
                generated_in: new Date(Date.UTC(2027, 0, 1)),
                is_actionable: true,
                updated_by: ACTOR,
            },
        });

        const result = await runItem(r1.id, 2027, 1, "SIMPLE_MOVING_AVERAGE");

        expect(result.processed_record_count).toBe(0);
        const row = await forecastOf(r1.id, 2027, 1);
        expect(Number(row?.base_forecast)).toBe(555);
        expect(row?.status).toBe("FINALIZED");
    });

    test("BR22: an FG item without the flag, an item in Trash, and old RM rows are not planned or changed", async () => {
        const plain = await fixture.createFg({ sku: `${PREFIX}PLAIN` });
        const trashed = await fixture.createRm({ sku: `${PREFIX}TRASH` });
        const planned = await fixture.createRm({ sku: `${PREFIX}PLAN` });
        for (const period of monthSeries(2026, 8, 4)) {
            await issue(plain.id, "FG", period, 30);
            await issue(trashed.id, "RM", period, 30);
            await issue(planned.id, "RM", period, 30);
        }
        await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });
        const oldRm = await prisma.rawMaterial.create({
            data: { id: `${PREFIX}old-rm`, barcode: `${PREFIX}OLD`, slug: `${PREFIX}old-rm`, name: "Old RM", updated_by: ACTOR },
        });
        const oldRow = await prisma.rMForecast.create({
            data: {
                rm_id: oldRm.id, month: 12, year: 2026, base_forecast: 77, final_forecast: 77,
                forecast_for: new Date(Date.UTC(2026, 11, 1)), generated_in: new Date(Date.UTC(2026, 11, 1)), updated_by: ACTOR,
            },
        });

        const result = await runItem(undefined, 2026, 12, "SIMPLE_MOVING_AVERAGE");

        expect(result.skipped_items).not.toContain(plain.sku);
        expect(result.skipped_items).not.toContain(trashed.sku);
        expect(await prisma.rMForecast.count({ where: { item_id: { in: [plain.id, trashed.id] } } })).toBe(0);
        expect(await prisma.rMForecast.count({ where: { item_id: planned.id } })).toBe(1);
        const after = await prisma.rMForecast.findUniqueOrThrow({ where: { id: oldRow.id } });
        expect(Number(after.base_forecast)).toBe(77);
        expect(after.updated_at.getTime()).toBe(oldRow.updated_at.getTime());
        expect(await prisma.rMForecast.count({ where: { rm_id: oldRm.id } })).toBe(1);
    });

    test("BR25: the safety row stores the z value of the item parameter row, and 1.65 without a row", async () => {
        const withRow = await fixture.createRm({ sku: `${PREFIX}ZROW` });
        const withoutRow = await fixture.createRm({ sku: `${PREFIX}ZDEF` });
        await prisma.rawMaterialForecastParam.create({ data: { item_id: withRow.id, item_type: "RM", z_value: 1.8 } });
        for (const period of monthSeries(2026, 8, 4)) {
            await issue(withRow.id, "RM", period, 50);
            await issue(withoutRow.id, "RM", period, 50);
        }

        await runItem(undefined, 2026, 12, "SIMPLE_MOVING_AVERAGE");

        const safetyOf = (itemId: string) => prisma.rMSafetyStock.findUnique({ where: { item_id_month_year: { item_id: itemId, month: 12, year: 2026 } } });
        expect(Number((await safetyOf(withRow.id))?.z_value_used)).toBe(1.8);
        expect(Number((await safetyOf(withoutRow.id))?.z_value_used)).toBe(1.65);
        expect(Number((await safetyOf(withRow.id))?.safety_stock_quantity)).toBe(0);
    });

    test("BR8, BR10: the run reads the lead time of the preferred item supplier and the live item stock", async () => {
        const item = await fixture.createRm({ sku: `${PREFIX}LIVE` });
        await fixture.addSupplier(item.id, "LT", { source: "LOCAL", leadTime: 21 });
        await fixture.setStock(item.id, "RM", 30);
        for (const period of monthSeries(2026, 8, 4)) await issue(item.id, "RM", period, 100);

        await runItem(item.id, 2026, 12, "SIMPLE_MOVING_AVERAGE");

        const safety = await prisma.rMSafetyStock.findUniqueOrThrow({ where: { item_id_month_year: { item_id: item.id, month: 12, year: 2026 } } });
        const row = await forecastOf(item.id, 2026, 12);
        expect(safety.lead_time_used).toBe(21);
        expect(Number(row?.base_forecast)).toBe(100);
        expect(Number(row?.need_produce)).toBe(Number(row?.final_forecast) - 30);
    });

    test("BR22: with FG Forecast active the run refuses and writes nothing", async () => {
        const item = await fixture.createRm({ sku: `${PREFIX}ACT` });
        for (const period of monthSeries(2026, 8, 4)) await issue(item.id, "RM", period, 100);
        await setRunSettings({ fg_forecast_active: true });

        await expect(runItem(item.id, 2026, 12)).rejects.toMatchObject({ statusCode: 409 });
        expect(await prisma.rMForecast.count({ where: { item_id: item.id } })).toBe(0);
    });
});

// ---- Model decisions (BR3, BR9) ----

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

const decimalOrNull = (value: { toString(): string } | null): number | null => (value === null ? null : Number(value));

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

type DecisionItem = { id: string; sku: string };

/** An RM item with 36 months of issuance from January 2024: the series of `usageAt`. */
async function createUsageItem(suffix: string): Promise<DecisionItem> {
    const item = await fixture.createRm({ sku: `${PREFIX}${suffix}` });
    await prisma.itemIssuance.createMany({
        data: Array.from({ length: 36 }, (_, index) => ({
            item_id: item.id,
            item_type: "RM" as const,
            channel_id: channelId,
            ...periodAt(index),
            qty: usageAt(index),
            created_by: ITEM_PLANNING_ACTOR,
        })),
    });
    return item;
}

async function seedDecision(
    itemId: string,
    year: number,
    month: number,
    chosenModel: ConcreteForecastModel,
    previousModel: ConcreteForecastModel | null = null,
) {
    await prisma.rmForecastModelDecision.create({
        data: {
            item_id: itemId,
            item_type: "RM",
            year,
            month,
            previous_model: previousModel,
            chosen_model: chosenModel,
            reason: "MANUAL",
            margin_used: 2,
            updated_by: ACTOR,
        },
    });
}

async function seedForecastRow(
    itemId: string,
    year: number,
    month: number,
    modelUsed: ConcreteForecastModel,
    status: "DRAFT" | "FINALIZED" = "DRAFT",
) {
    await prisma.rMForecast.create({
        data: {
            item_id: itemId,
            item_type: "RM",
            year,
            month,
            model_used: modelUsed,
            status,
            base_forecast: 111,
            final_forecast: 111,
            forecast_for: new Date(Date.UTC(year, month - 1, 1)),
            generated_in: new Date(Date.UTC(2026, 0, 1)),
            updated_by: ACTOR,
        },
    });
}

async function itemLockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting
        FROM pg_stat_activity
        WHERE datname = current_database()
          AND wait_event_type = 'Lock'
          AND query ILIKE '%FROM "items"%FOR UPDATE%'`;
    return row?.waiting ?? 0;
}

async function waitUntil(done: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

/** Holds the item row lock; `beforeCommit` runs in the holder transaction after release. */
async function holdItemLock(
    itemId: string,
    beforeCommit: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<void>,
): Promise<{ release: () => Promise<void> }> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "items" WHERE id = ${itemId} FOR UPDATE`;
        taken();
        await released;
        await beforeCommit(tx);
    }, { timeout: 20_000 });
    await lockTaken;
    return { release: async () => { release(); await holder; } };
}

describe("runRmForecast — model decisions on items (BR3, BR9)", () => {
    beforeEach(setupSuite);
    afterEach(teardownSuite);

    test("AC1: Auto changes from the previous THETA when its gap to the lowest MAPE is above the margin", async () => {
        const itemX = await createUsageItem("ac1");
        const november = windowScores(2026, 11);
        const best = lowestOf(november);
        expect(best).not.toBe("THETA");
        const margin = marginBelowGap(november);
        await setRunSettings({ auto_switch_margin: margin });
        await seedDecision(itemX.id, 2026, 10, "THETA");

        await runItem(itemX.id, 2026, 11);

        expect(decisionValues(await decisionOf(itemX.id, 2026, 11))).toEqual({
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
        const forecast = await forecastOf(itemX.id, 2026, 11);
        expect(forecast?.model_used).toBe(best);
        expect(Number(forecast?.mape)).toBe(november[best]);
    });

    test("AC2: Auto keeps THETA within the margin and stores its 6-point MAPE", async () => {
        const itemX = await createUsageItem("ac2");
        const november = windowScores(2026, 11);
        const best = lowestOf(november);
        const margin = marginAboveGap(november);
        await setRunSettings({ auto_switch_margin: margin });
        await seedDecision(itemX.id, 2026, 10, "THETA");

        await runItem(itemX.id, 2026, 11);

        expect(decisionValues(await decisionOf(itemX.id, 2026, 11))).toEqual({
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
        const forecast = await forecastOf(itemX.id, 2026, 11);
        expect(forecast?.model_used).toBe("THETA");
        expect(Number(forecast?.mape)).toBe(november.THETA);
    });

    test("AC6: an item without a decision and without a month M−1 row gets the lowest MAPE as a new item", async () => {
        const itemY = await createUsageItem("ac6");
        const november = windowScores(2026, 11);
        const best = lowestOf(november);

        await runItem(itemY.id, 2026, 11);

        expect(decisionValues(await decisionOf(itemY.id, 2026, 11))).toEqual({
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
        const itemX = await createUsageItem("ac9");
        const november = windowScores(2026, 11);
        const best = lowestOf(november);
        await seedDecision(itemX.id, 2026, 10, "THETA");
        await setRunSettings({ auto_switch_margin: marginBelowGap(november) });
        await runItem(itemX.id, 2026, 11);
        expect((await decisionOf(itemX.id, 2026, 11))?.chosen_model).toBe(best);
        await runItem(itemX.id, 2026, 10, "SIMPLE_MOVING_AVERAGE");
        expect((await decisionOf(itemX.id, 2026, 10))?.chosen_model).toBe("SIMPLE_MOVING_AVERAGE");
        await setRunSettings({ auto_switch_margin: marginAboveGap(november) });

        await runItem(itemX.id, 2026, 11);

        const rows = await prisma.rmForecastModelDecision.findMany({ where: { item_id: itemX.id, year: 2026, month: 11 } });
        expect(rows).toHaveLength(1);
        expect(decisionValues(rows[0]!)).toMatchObject({
            previous_model: "THETA",
            previous_mape: november.THETA,
            chosen_model: "THETA",
            reason: "KEPT",
        });
    });

    test("AC10: a manual THETA of October is the previous model of an Auto run in November", async () => {
        const itemX = await createUsageItem("ac10");
        const november = windowScores(2026, 11);
        await runItem(itemX.id, 2026, 10, "THETA");
        await setRunSettings({ auto_switch_margin: marginAboveGap(november) });

        await runItem(itemX.id, 2026, 11);

        expect(decisionValues(await decisionOf(itemX.id, 2026, 11))).toMatchObject({
            previous_model: "THETA",
            chosen_model: "THETA",
            reason: "KEPT",
        });
    });

    test("AC29: a manual October run stores the previous THETA without its MAPE and the chosen ETS with its MAPE", async () => {
        const itemX = await createUsageItem("ac29");
        const october = windowScores(2026, 10);
        await seedDecision(itemX.id, 2026, 9, "THETA");

        await runItem(itemX.id, 2026, 10, "ETS");

        expect(decisionValues(await decisionOf(itemX.id, 2026, 10))).toEqual({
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

    test("AC23: a manual THETA stores its 6-point MAPE, reason manual, and no best model", async () => {
        const itemX = await createUsageItem("ac23");
        const november = windowScores(2026, 11);
        const allPointMape = runForecastEngine("THETA", historyBefore(2026, 11), 1, {
            selectionMetric: "MAPE",
            mapeThreshold: null,
            metricMode: "ROLLING",
        }).mape!;
        expect(Math.round(allPointMape * 100)).not.toBe(Math.round(november.THETA * 100));

        await runItem(itemX.id, 2026, 11, "THETA");

        expect(decisionValues(await decisionOf(itemX.id, 2026, 11))).toEqual({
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
        expect(Number((await forecastOf(itemX.id, 2026, 11))?.mape)).toBe(november.THETA);
    });

    test("AC18: an item skipped in October takes its previous model from the September decision", async () => {
        const itemX = await createUsageItem("ac18");
        const november = windowScores(2026, 11);
        await seedDecision(itemX.id, 2026, 9, "THETA");
        await setRunSettings({ auto_switch_margin: marginAboveGap(november) });

        await runItem(itemX.id, 2026, 11);

        expect(decisionValues(await decisionOf(itemX.id, 2026, 11))).toMatchObject({
            previous_model: "THETA",
            chosen_model: "THETA",
            reason: "KEPT",
        });
    });

    test("AC19: a deleted November row keeps its decision, and the next run of November keeps the frozen previous THETA", async () => {
        const itemX = await createUsageItem("ac19");
        const november = windowScores(2026, 11);
        await seedDecision(itemX.id, 2026, 10, "THETA");
        await setRunSettings({ auto_switch_margin: marginBelowGap(november) });
        await runItem(itemX.id, 2026, 11);
        const first = await decisionOf(itemX.id, 2026, 11);
        expect(first?.previous_model).toBe("THETA");

        // The reset of item rows is T11; the row is removed here as the reset removes it, and the decision stays.
        await prisma.rMForecast.deleteMany({ where: { item_id: itemX.id, year: 2026, month: 11 } });
        expect((await decisionOf(itemX.id, 2026, 11))?.id).toBe(first!.id);
        await prisma.rmForecastModelDecision.update({
            where: { item_id_year_month: { item_id: itemX.id, year: 2026, month: 10 } },
            data: { chosen_model: "SIMPLE_MOVING_AVERAGE" },
        });
        await setRunSettings({ auto_switch_margin: marginAboveGap(november) });
        await runItem(itemX.id, 2026, 11);

        const rerun = await decisionOf(itemX.id, 2026, 11);
        expect(rerun?.id).toBe(first!.id);
        expect(decisionValues(rerun)).toMatchObject({ previous_model: "THETA", chosen_model: "THETA", reason: "KEPT" });
        expect((await forecastOf(itemX.id, 2026, 11))?.model_used).toBe("THETA");
    });

    test("AC20: without a decision, an October row last written before the release time is the previous model", async () => {
        const itemX = await createUsageItem("ac20");
        const november = windowScores(2026, 11);
        await seedForecastRow(itemX.id, 2026, 10, "THETA");
        await prisma.$executeRaw`UPDATE "rm_forecasts" SET updated_at = '2026-11-30 09:00:00' WHERE item_id = ${itemX.id}`;
        await prisma.$executeRaw`UPDATE "forecast_settings" SET model_decisions_since = '2026-12-01 10:00:00' WHERE id = 1`;
        await setRunSettings({ auto_switch_margin: marginAboveGap(november) });

        await runItem(itemX.id, 2026, 11);

        expect(decisionValues(await decisionOf(itemX.id, 2026, 11))).toMatchObject({
            previous_model: "THETA",
            chosen_model: "THETA",
            reason: "KEPT",
        });
    });

    test("AC22: a FINALIZED November keeps its forecast and its decision when November runs again", async () => {
        const itemX = await createUsageItem("ac22");
        await seedForecastRow(itemX.id, 2026, 11, "THETA", "FINALIZED");
        await seedDecision(itemX.id, 2026, 11, "THETA", "THETA");
        const before = await decisionOf(itemX.id, 2026, 11);
        await setRunSettings({ auto_mape_threshold: 1 });

        const result = await runItem(itemX.id, 2026, 11);

        expect(result.processed_record_count).toBe(0);
        const forecast = await forecastOf(itemX.id, 2026, 11);
        expect(forecast?.status).toBe("FINALIZED");
        expect(forecast?.model_used).toBe("THETA");
        expect(await decisionOf(itemX.id, 2026, 11)).toEqual(before);
    });

    test("AC28, AC21: a month M−1 row counts only when it was last written before the release time", async () => {
        const itemAfter = await createUsageItem("ac28-after");
        const itemBefore = await createUsageItem("ac28-before");
        const december = windowScores(2026, 12);
        await seedForecastRow(itemAfter.id, 2026, 11, "THETA");
        await seedForecastRow(itemBefore.id, 2026, 11, "THETA");
        await prisma.$executeRaw`UPDATE "forecast_settings" SET model_decisions_since = '2026-12-01 10:00:00' WHERE id = 1`;
        await prisma.$executeRaw`UPDATE "rm_forecasts" SET updated_at = '2026-12-01 11:00:00' WHERE item_id = ${itemAfter.id}`;
        await prisma.$executeRaw`UPDATE "rm_forecasts" SET updated_at = '2026-11-30 10:00:00' WHERE item_id = ${itemBefore.id}`;
        await setRunSettings({ auto_switch_margin: marginAboveGap(december) });

        await runItem(itemAfter.id, 2026, 12);
        await runItem(itemBefore.id, 2026, 12);

        expect(decisionValues(await decisionOf(itemAfter.id, 2026, 12))).toMatchObject({
            previous_model: null,
            previous_mape: null,
            chosen_model: lowestOf(december),
            reason: "NEW",
        });
        expect(decisionValues(await decisionOf(itemBefore.id, 2026, 12))).toMatchObject({
            previous_model: "THETA",
            previous_mape: december.THETA,
            chosen_model: "THETA",
            reason: "KEPT",
        });
    });

    test("AB5: a decision of M−1 committed between the read and the chunk lock skips the item and keeps its rows", async () => {
        const itemX = await createUsageItem("ab5-x");
        const itemY = await createUsageItem("ab5-y");
        await seedForecastRow(itemX.id, 2026, 11, "MA3");
        const holder = await holdItemLock(itemX.id, async (tx) => {
            await tx.rmForecastModelDecision.create({
                data: { item_id: itemX.id, item_type: "RM", year: 2026, month: 10, chosen_model: "SIMPLE_MOVING_AVERAGE", reason: "MANUAL", margin_used: 2 },
            });
        });

        const run = runItem(undefined, 2026, 11);
        await waitUntil(async () => (await itemLockWaiters()) >= 1);
        await holder.release();
        const result = await run;

        expect(result.skipped_items).toContain(itemX.sku);
        expect(await decisionOf(itemX.id, 2026, 11)).toBeNull();
        const keptRow = await forecastOf(itemX.id, 2026, 11);
        expect(keptRow?.model_used).toBe("MA3");
        expect(Number(keptRow?.base_forecast)).toBe(111);
        expect((await decisionOf(itemY.id, 2026, 11))?.reason).toBe("NEW");
    });

    test("AB5: a targeted run and a global run of the same period leave one decision with the first frozen previous model", async () => {
        const itemX = await createUsageItem("ab5-par");
        await seedDecision(itemX.id, 2026, 10, "THETA");

        const results = await Promise.allSettled([runItem(itemX.id, 2026, 11), runItem(undefined, 2026, 11)]);

        expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
        const rows = await prisma.rmForecastModelDecision.findMany({ where: { item_id: itemX.id, year: 2026, month: 11 } });
        expect(rows).toHaveLength(1);
        expect(rows[0]!.previous_model).toBe("THETA");
    });
});

describe("readRmPreviousModels (D09)", () => {
    beforeEach(setupSuite);
    afterEach(teardownSuite);

    test("reads the previous models of 1 and of 500 items with one query each, in the BR3 order", async () => {
        const itemOwn = await fixture.createRm({ sku: `${PREFIX}read-own` });
        const itemEarlier = await fixture.createRm({ sku: `${PREFIX}read-earlier` });
        await seedDecision(itemOwn.id, 2026, 11, "ETS", null);
        await seedDecision(itemOwn.id, 2026, 10, "THETA");
        await seedDecision(itemEarlier.id, 2026, 8, "MA3");
        await seedDecision(itemEarlier.id, 2026, 9, "THETA");
        await seedDecision(itemEarlier.id, 2026, 12, "ETS");
        let queries = 0;
        const countingDb = {
            $queryRaw: ((query: TemplateStringsArray, ...values: unknown[]) => {
                queries += 1;
                return prisma.$queryRaw(query, ...values);
            }) as typeof prisma.$queryRaw,
        };
        const manyIds = [itemOwn.id, itemEarlier.id, ...Array.from({ length: 498 }, (_, i) => `${PREFIX}none-${i}`)];

        const one = await readRmPreviousModels(countingDb, [itemEarlier.id], { year: 2026, month: 11 });
        const oneQueries = queries;
        const many = await readRmPreviousModels(countingDb, manyIds, { year: 2026, month: 11 });

        expect(oneQueries).toBe(1);
        expect(queries).toBe(2);
        expect(one).toEqual(new Map([[itemEarlier.id, "THETA"]]));
        expect(many.size).toBe(500);
        expect(many.get(itemOwn.id)).toBeNull();
        expect(many.get(itemEarlier.id)).toBe("THETA");
        expect(many.get(`${PREFIX}none-0`)).toBeNull();
    });
});
