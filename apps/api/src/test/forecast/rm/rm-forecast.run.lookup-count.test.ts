import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
    findEligibleItemsForRun,
    groupRmRowsByItem,
    processRmRunChunk,
    runRmForecast,
    type BatchRmRow,
    type RmRunLookupDb,
    type SafetyStockRmSeed,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.run.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import { ITEM_PLANNING_ACTOR, itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// D09, T09, AC44 (BR22): the RM engine reads and writes per chunk, not per item. The per-row fallback of the lookup (a corrupt
// text value fails the global read) reads the items in batches. The statement count of the run and of a chunk is the same
// for 3 and for 30 items.
const PREFIX = "S3B2L-";
const fixture = itemPlanningFixture(PREFIX);
const CHANNEL_CODE = "S3B2L_CH_1";

async function cleanup(): Promise<void> {
    await fixture.cleanup();
}

const seed = async (count: number, tag: string): Promise<string[]> => {
    const ids: string[] = [];
    for (let index = 0; index < count; index += 1) ids.push((await fixture.createRm({ sku: `${PREFIX}${tag}${index}` })).id);
    return ids;
};

type FindManyArgs = Parameters<RmRunLookupDb["item"]["findMany"]>[0];

// The global read fails like a corrupt row; a read that includes a corrupt id fails too. The others use the real database.
const lookupDb = (corruptIds: ReadonlySet<string>): RmRunLookupDb => ({
    item: {
        findMany: async (args: FindManyArgs) => {
            const filter = (args.where as { id?: string | { in: string[] } }).id;
            if (filter === undefined) throw new Error("Invalid byte sequence");
            const ids = typeof filter === "string" ? [filter] : filter.in;
            if (ids.some((id) => corruptIds.has(id))) throw new Error("Invalid byte sequence");
            return prisma.item.findMany(args);
        },
    },
    $queryRaw: ((...args: unknown[]) => (prisma.$queryRaw as (...rest: unknown[]) => unknown)(...args)) as RmRunLookupDb["$queryRaw"],
});

const statementsFor = async (corrupt: ReadonlySet<string>) => {
    let calls = 0;
    const result = await findEligibleItemsForRun(countingTx(lookupDb(corrupt), () => { calls += 1; }), undefined);
    return { calls, result };
};

describe("findEligibleItemsForRun per-row fallback (D09, AC44)", () => {
    beforeEach(cleanup);
    afterEach(cleanup);

    test("runs the same number of statements for 3 and for 30 items", async () => {
        await seed(3, "a");
        const few = await statementsFor(new Set());
        await cleanup();
        await seed(30, "b");
        const many = await statementsFor(new Set());

        expect(few.result.items).toHaveLength(3);
        expect(many.result.items).toHaveLength(30);
        expect(many.calls).toBe(few.calls);
    });

    test("skips only the corrupt item and returns every other item in id order", async () => {
        const ids = await seed(9, "c");
        const corrupt = [...ids].sort()[4]!;

        const { result } = await statementsFor(new Set([corrupt]));

        const corruptItem = await prisma.item.findUniqueOrThrow({ where: { id: corrupt }, select: { sku: true } });
        expect(result.skippedItemIds).toEqual([corrupt]);
        expect(result.skippedSkus).toEqual([corruptItem.sku]);
        expect(result.unreadableSkippedCount).toBe(0);
        expect(result.items.map((item) => item.id)).toEqual([...ids].sort().filter((id) => id !== corrupt));
    });
});

const chunkInputs = (ids: string[]) => {
    const rows: BatchRmRow[] = ids.map((id) => ({
        item_id: id, month: 12, year: 2026, base_forecast: 100, trend: "STABLE", model_used: "LINEAR_REGRESSION",
        system_ratio: 0, is_actionable: true, absolute_error: 1, mape: 5, current_stock: 10,
    }));
    const seeds = new Map<string, SafetyStockRmSeed>(ids.map((id) => [id, {
        item_id: id, mae: 1, ss_qty: 0, ss_ratio: 0, z_value: 1.65, lead_time_used: null, total_forecast: 100, avg_forecast: 100,
    }]));
    return { rowsByItem: groupRmRowsByItem(rows), safetyStockSeeds: seeds };
};

const chunkStatements = async (ids: string[]): Promise<number> => {
    let calls = 0;
    await prisma.$transaction(async (tx) => {
        const counted = countingTx(tx, () => { calls += 1; });
        const result = await processRmRunChunk({
            tx: counted,
            chunkItemIds: [...ids].sort(),
            isTargetedRun: false,
            ...chunkInputs(ids),
            existingAdditionalRatios: new Map(),
            monthsRange: [{ month: 12, year: 2026 }],
            startMonth: 12,
            startYear: 2026,
            generatedIn: "2026-12-01",
            actorEmail: ITEM_PLANNING_ACTOR,
        });
        expect(result.recordCount).toBe(ids.length);
    });
    return calls;
};

describe("RM engine statement count (D09, T09)", () => {
    beforeEach(cleanup);
    afterEach(cleanup);

    test("a chunk of 3 and a chunk of 30 items run the same number of statements", async () => {
        // The chunk reads the mode first (S22, D14): the chunk needs FG Forecast inactive.
        const setting = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
        await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: false } });
        try {
            const few = await chunkStatements(await seed(3, "a"));
            await cleanup();
            const many = await chunkStatements(await seed(30, "b"));

            expect(few).toBeGreaterThan(0);
            expect(many).toBe(few);
        } finally {
            await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: setting.fg_forecast_active } });
        }
    });

    test("a run of 3 and a run of 30 items run the same number of top-level statements", async () => {
        const setting = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
        await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: false } });
        try {
            const run = async (count: number, tag: string): Promise<number> => {
                const channel = await prisma.issuanceChannel.upsert({
                    where: { code: CHANNEL_CODE },
                    create: { code: CHANNEL_CODE, name: "S3B2L channel", created_by: ITEM_PLANNING_ACTOR },
                    update: {},
                });
                const ids = await seed(count, tag);
                for (const id of ids) {
                    await prisma.itemIssuance.createMany({
                        data: [8, 9, 10, 11].map((month) => ({
                            item_id: id, item_type: "RM" as const, channel_id: channel.id, year: 2026, month, qty: 10, created_by: ITEM_PLANNING_ACTOR,
                        })),
                    });
                }
                let calls = 0;
                const result = await runRmForecast(
                    countingTx(prisma, () => { calls += 1; }),
                    { start_year: 2026, start_month: 12, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" },
                    ITEM_PLANNING_ACTOR,
                );
                expect(result.processed_rm_count).toBeGreaterThanOrEqual(count);
                return calls;
            };
            const few = await run(3, "a");
            await cleanup();
            const many = await run(30, "b");

            expect(many).toBe(few);
        } finally {
            await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: setting.fg_forecast_active } });
        }
    });
});
