import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { createItem } from "../../../../modules/application/item/shared/item.shared.js";
import {
    applyIssuanceImportBatch,
    ISSUANCE_IMPORT_BATCH_SIZE,
    type IssuanceImportEntry,
} from "../../../../modules/application/item/issuance/import/bulk/bulk.upsert.js";

// T9: the batch of the import worker (D09, D14, N5): a fixed number of queries per batch.

const PREFIX = "IIB-";
const ACTOR = "item-iss-bulk@test.local";
const PERIOD = { year: 2026, month: 10 };
const CHANNEL = `${PREFIX}SHOPEE`;

async function cleanup(): Promise<void> {
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: `${PREFIX}PCS` } });
    await prisma.finishGoodSize.deleteMany({ where: { size: 9972 } });
    await prisma.issuanceChannel.deleteMany({ where: { code: CHANNEL } });
}

beforeEach(cleanup);
afterAll(cleanup);

// Counts the raw statements of one transaction. The batch uses `$queryRaw` and `$executeRaw` only.
const withCount = async <T>(run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<{ result: T; queries: number }> => {
    let queries = 0;
    const result = await prisma.$transaction(async (tx) => {
        const counted = new Proxy(tx, {
            get(target, property, receiver) {
                const value = Reflect.get(target, property, receiver) as unknown;
                if ((property === "$queryRaw" || property === "$executeRaw") && typeof value === "function") {
                    return (...args: unknown[]) => { queries++; return (value as (...a: unknown[]) => unknown).apply(target, args); };
                }
                return value;
            },
        });
        return run(counted);
    }, { timeout: 60_000 });
    return { result, queries };
};

const seedItems = async (count: number) => {
    await prisma.issuanceChannel.create({ data: { code: CHANNEL, name: "Shopee", created_by: ACTOR } });
    const template = await createItem(
        { type: "FG", data: { sku: `${PREFIX}I0000`, name: `${PREFIX}Item`, category: `${PREFIX}Cat`, unit: `${PREFIX}PCS`, size: 9972, gender: "UNISEX" } },
        ACTOR,
    );
    const row = await prisma.item.findUniqueOrThrow({ where: { id: template.id } });
    await prisma.item.createMany({
        data: Array.from({ length: count - 1 }, (_, index) => ({
            sku: `${PREFIX}I${String(index + 1).padStart(4, "0")}`, type: "FG" as const, name: `${PREFIX}Item`,
            category_id: row.category_id, unit_id: row.unit_id, size_id: row.size_id, gender: "UNISEX" as const,
        })),
    });
    const items = await prisma.item.findMany({ where: { sku: { startsWith: PREFIX } }, orderBy: { sku: "asc" }, select: { id: true, sku: true } });
    return items.map((item, index): IssuanceImportEntry => ({ source_row: index + 2, sku: item.sku, item_id: item.id, channel_code: CHANNEL, qty: index + 1 }));
};

// RM items are created through createItem: the type of an item cannot change afterwards.
const seedRmEntries = async (othersFlags: boolean[]): Promise<IssuanceImportEntry[]> => {
    await prisma.issuanceChannel.upsert({ where: { code: CHANNEL }, update: {}, create: { code: CHANNEL, name: "Shopee", created_by: ACTOR } });
    const items = await Promise.all(othersFlags.map((isOthers, index) => createItem(
        { type: "RM", data: { sku: `${PREFIX}R${index}`, name: `${PREFIX}Botol`, category: `${PREFIX}Cat`, unit: `${PREFIX}PCS`, is_others: isOthers } },
        ACTOR,
    )));
    return items.map((item, index): IssuanceImportEntry => ({ source_row: index + 2, sku: item.sku, item_id: item.id, channel_code: CHANNEL, qty: index + 1 }));
};

describe("applyIssuanceImportBatch", () => {
    test("the query count of a batch does not grow with the entry count", async () => {
        const entries = await seedItems(ISSUANCE_IMPORT_BATCH_SIZE);

        const small = await withCount((tx) => applyIssuanceImportBatch(tx, "FG", PERIOD, entries.slice(0, 2), ACTOR));
        await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
        const large = await withCount((tx) => applyIssuanceImportBatch(tx, "FG", PERIOD, entries, ACTOR));

        expect(small.result).toMatchObject({ written: 2, unchanged: 0, skipped_locked: 0, failed: 0 });
        expect(large.result).toMatchObject({ written: ISSUANCE_IMPORT_BATCH_SIZE, failed: 0 });
        expect(large.queries).toBe(small.queries);
        expect(large.queries).toBeLessThanOrEqual(4);
        expect(await prisma.itemIssuance.count({ where: { item: { sku: { startsWith: PREFIX } } } })).toBe(ISSUANCE_IMPORT_BATCH_SIZE);
    });

    test("D14 / BR6: a channel deactivation waits for a running batch that wrote to the channel", async () => {
        const entries = await seedItems(2);
        let releaseBatch: () => void = () => {};
        const hold = new Promise<void>((resolve) => { releaseBatch = resolve; });
        let applied: () => void = () => {};
        const batchApplied = new Promise<void>((resolve) => { applied = resolve; });

        const batch = prisma.$transaction(async (tx) => {
            const outcome = await applyIssuanceImportBatch(tx, "FG", PERIOD, entries, ACTOR);
            applied();
            await hold;
            return outcome;
        }, { timeout: 60_000 });
        await batchApplied;
        let deactivated = false;
        const deactivation = prisma.issuanceChannel.update({ where: { code: CHANNEL }, data: { is_active: false } }).then(() => { deactivated = true; });
        await Bun.sleep(400);
        const waitedForBatch = !deactivated;
        releaseBatch();
        const outcome = await batch;
        await deactivation;

        expect(waitedForBatch).toBe(true);
        expect(outcome).toMatchObject({ written: 2, failed: 0 });
        expect(await prisma.itemIssuance.count({ where: { item: { sku: { startsWith: PREFIX } } } })).toBe(2);
    });

    test("D14 / BR6: a deactivation that committed before the batch leaves the channel without writes", async () => {
        const entries = await seedItems(2);
        await prisma.issuanceChannel.update({ where: { code: CHANNEL }, data: { is_active: false } });

        const { result } = await withCount((tx) => applyIssuanceImportBatch(tx, "FG", PERIOD, entries, ACTOR));

        expect(result).toMatchObject({ written: 0, failed: 2 });
        expect(await prisma.itemIssuance.count({ where: { item: { sku: { startsWith: PREFIX } } } })).toBe(0);
    });

    test("BR2 / AC5: an RM batch writes an item with Others off and an item with Others on", async () => {
        const entries = await seedRmEntries([false, true]);

        const { result } = await withCount((tx) => applyIssuanceImportBatch(tx, "RM", PERIOD, entries, ACTOR));

        expect(result).toMatchObject({ written: 2, failed: 0 });
        expect(await prisma.itemIssuance.count({ where: { item: { sku: { startsWith: PREFIX } }, item_type: "RM" } })).toBe(2);
    });

    test("an RM batch fails a Trash item and an item of the other type, with a message that does not name Others", async () => {
        const fg = (await seedItems(1))[0]!;
        const [trashed, live] = await seedRmEntries([false, false]);
        await prisma.item.update({ where: { id: trashed!.item_id }, data: { deleted_at: new Date() } });

        const { result } = await withCount((tx) => applyIssuanceImportBatch(tx, "RM", PERIOD, [trashed!, live!, { ...fg, source_row: 9 }], ACTOR));

        expect(result).toMatchObject({ written: 1, failed: 2 });
        expect(result.warnings.map((warning) => warning.row)).toEqual([2, 9]);
        expect(result.warnings.every((warning) => !warning.message.includes("Others"))).toBe(true);
    });

    test("an empty batch runs no query", async () => {
        const { result, queries } = await withCount((tx) => applyIssuanceImportBatch(tx, "FG", PERIOD, [], ACTOR));

        expect(queries).toBe(0);
        expect(result).toEqual({ written: 0, unchanged: 0, skipped_locked: 0, failed: 0, warnings: [] });
    });
});
