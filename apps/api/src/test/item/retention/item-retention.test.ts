import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { createItem } from "../../../modules/application/item/shared/item.shared.js";
import { restoreItem } from "../../../modules/application/item/shared/item-trash.shared.js";
import {
    ITEM_RETENTION_BATCH,
    archiveItemBatch,
    archiveTrashedItems,
    purgeItemArchive,
} from "../../../modules/application/item/retention/item-retention.service.js";
import { ITEM_RETENTION_LOCK_KEY } from "../../../modules/application/item/retention/item-retention.queue.js";
import { processItemRetentionJob } from "../../../modules/application/item/retention/item-retention.worker.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { lineOf, seedRecipe } from "../../production/recipe/recipe.fixture.js";
import { newWarehouse, postStock } from "../../warehouse/item-stock/stock.fixture.js";

// T12: retention of items in Trash (BR2, BR9, AC11, D11, D14, J03). S7a: an item with stock history is never archived (BR19).

const PREFIX = "IRT-";
const STOCK_WAREHOUSE = "irt-gdg";
const TRANSFER_SLUG = "irt-trf";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9923;
const ACTOR = "item-retention-test@test.local";
const DAY = 86_400_000;
const NOW = new Date("2026-11-27T02:45:00.000Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);
const fakeJob = { id: "item-retention-cron", name: "item-retention", data: {} };

const seedRm = (sku: string) =>
    createItem({ type: "RM", data: { sku, name: `${PREFIX}Botol`, category: `${PREFIX}Botol`, unit: UNIT } }, ACTOR);

async function seedTrashed(sku: string, daysInTrash: number | null): Promise<string> {
    const item = await seedRm(sku);
    if (daysInTrash !== null) await prisma.item.update({ where: { id: item.id }, data: { deleted_at: daysAgo(daysInTrash) } });
    return item.id;
}

async function seedArchiveRow(sku: string, daysArchived: number): Promise<string> {
    const item = await seedRm(sku);
    const row = await prisma.item.findUniqueOrThrow({ where: { id: item.id } });
    await prisma.item.delete({ where: { id: item.id } });
    await prisma.itemArchive.create({
        data: {
            id: row.id, sku: row.sku, type: row.type, name: row.name, category_id: row.category_id, unit_id: row.unit_id,
            status: row.status, is_others: row.is_others, version: row.version, created_at: row.created_at, updated_at: row.updated_at,
            deleted_at: daysAgo(daysArchived + 90), archived_at: daysAgo(daysArchived),
        },
    });
    return row.id;
}

const liveIds = async () => (await prisma.item.findMany({ where: { sku: { startsWith: PREFIX } }, select: { sku: true } })).map((r) => r.sku).sort();
const archivedSkus = async () => (await prisma.itemArchive.findMany({ where: { sku: { startsWith: PREFIX } }, select: { sku: true } })).map((r) => r.sku).sort();

async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
}

async function waitForLockWaiter(): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if ((await lockWaiters()) > 0) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

type Hold = { release: () => void; done: Promise<unknown> };

// Holds a transaction open after `work` ran, so its row locks stay until `release`.
async function holdTransaction(work: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<unknown>): Promise<Hold> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const done = prisma.$transaction(async (tx) => {
        await work(tx);
        taken();
        await released;
    }, { timeout: 20_000 });
    await lockTaken;
    return { release, done };
}

async function cleanup(): Promise<void> {
    // Transfer lines and headers go before the items and the Warehouses (Restrict FKs, L144, BR19 S7c1).
    await prisma.stockTransferItem.deleteMany({ where: { transfer: { slug: { startsWith: TRANSFER_SLUG } } } });
    await prisma.stockTransfer.deleteMany({ where: { slug: { startsWith: TRANSFER_SLUG } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: TRANSFER_SLUG } } });
    // Lines go before the recipes and the recipes before the items (Restrict FKs, L144).
    await prisma.productionRecipeLine.deleteMany({
        where: { OR: [{ recipe: { item: { sku: { startsWith: PREFIX } } } }, { component: { sku: { startsWith: PREFIX } } }] },
    });
    await prisma.productionRecipe.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: `${PREFIX}CH` } });
    // Item stock rows go before the items and the Warehouse (Restrict FKs, BR19).
    await prisma.itemStockMovement.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.itemStockBalance.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemStockMovement.deleteMany({ where: { warehouse: { slug: STOCK_WAREHOUSE } } });
    await prisma.itemStockBalance.deleteMany({ where: { warehouse: { slug: STOCK_WAREHOUSE } } });
    await prisma.warehouse.deleteMany({ where: { slug: STOCK_WAREHOUSE } });
    await prisma.itemArchive.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: "system@system.local", description: { contains: "Retensi item" } } });
    await redisClient.del(ITEM_RETENTION_LOCK_KEY);
}

beforeEach(cleanup);
afterAll(cleanup);

describe("item retention: archive (AC11, BR9)", () => {
    test("moves an item in Trash for 91 days to the archive; live and 89-day items stay", async () => {
        const old = await seedTrashed(`${PREFIX}OLD`, 91);
        await seedTrashed(`${PREFIX}LIVE`, null);
        await seedTrashed(`${PREFIX}RECENT`, 89);

        const moved = await archiveTrashedItems(NOW);

        expect(moved).toBe(1);
        expect(await liveIds()).toEqual([`${PREFIX}LIVE`, `${PREFIX}RECENT`]);
        const archive = await prisma.itemArchive.findUniqueOrThrow({ where: { id: old } });
        expect(archive).toMatchObject({ sku: `${PREFIX}OLD`, type: "RM", name: `${PREFIX}Botol`, status: "ACTIVE" });
        expect(archive.deleted_at?.getTime()).toBe(daysAgo(91).getTime());
        expect(archive.archived_at.getTime()).toBe(NOW.getTime());
    });

    test("does not archive a Trash item with stock history, even past 90 days (BR19, AC21)", async () => {
        await newWarehouse({ slug: STOCK_WAREHOUSE, name: "IRT Gudang", types: ["RAW_MATERIAL"] });
        const warehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: STOCK_WAREHOUSE }, select: { id: true } });
        const stocked = (await seedRm(`${PREFIX}STK`)).id;
        await postStock(warehouse.id, [{ itemId: stocked, itemType: "RM", delta: 1 }]);
        await prisma.item.update({ where: { id: stocked }, data: { deleted_at: daysAgo(91) } });

        const moved = await archiveTrashedItems(NOW);

        expect(moved).toBe(0);
        expect(await liveIds()).toContain(`${PREFIX}STK`);
        expect(await archivedSkus()).not.toContain(`${PREFIX}STK`);
    });

    // S7c1 (BR19, item-stock data.md → Delete strategy S7c1): the only reference is one ITEM transfer line. It has no
    // balance and no movement, so only the transfer check can skip it. Without that check the delete fails on the Restrict key.
    test("skips a Trash item whose only reference is an ITEM transfer line; the other candidates move and the batch does not throw", async () => {
        const kept = await seedTrashed(`${PREFIX}TRF`, 91);
        const moved = await seedTrashed(`${PREFIX}PLAIN`, 91);
        const [source, destination] = await Promise.all(["src", "dst"].map((name) =>
            prisma.warehouse.create({ data: { slug: `${TRANSFER_SLUG}-${name}`, name: `IRT ${name}`, type: ["RAW_MATERIAL"] }, select: { id: true } })));
        const transfer = await prisma.stockTransfer.create({
            data: {
                slug: `${TRANSFER_SLUG}-1`, document_number: "IRT-TRF-0001", entity_type: "RM", stock_domain: "ITEM",
                source_warehouse_id: source!.id, destination_warehouse_id: destination!.id,
                created_by_id: "aaaaaaaa-0000-0000-0000-0000000000a1", created_by: ACTOR,
            },
            select: { id: true },
        });
        await prisma.stockTransferItem.create({
            data: { transfer_id: transfer.id, stock_domain: "ITEM", item_id: kept, item_type: "RM", stock_condition: "GOOD", requested_qty: 1 },
        });

        await expect(archiveTrashedItems(NOW)).resolves.toBe(1);

        expect(await liveIds()).toEqual([`${PREFIX}TRF`]);
        expect(await archivedSkus()).toEqual([`${PREFIX}PLAIN`]);
        expect(await prisma.itemArchive.count({ where: { id: moved } })).toBe(1);
        expect(await prisma.stockTransferItem.count({ where: { item_id: kept } })).toBe(1);
    });

    test("parent BR9, D11: the archive keeps Rencanakan Pembelian of an FG item", async () => {
        const item = await createItem(
            { type: "FG", data: { sku: `${PREFIX}FGPP`, name: `${PREFIX}Parfum`, category: `${PREFIX}Parfum`, unit: UNIT, size: SIZE, gender: "WOMEN", plan_purchase: true } },
            ACTOR,
        );
        await prisma.item.update({ where: { id: item.id }, data: { deleted_at: daysAgo(91) } });

        expect(await archiveTrashedItems(NOW)).toBe(1);

        const archive = await prisma.itemArchive.findUniqueOrThrow({ where: { id: item.id } });
        expect(archive).toMatchObject({ type: "FG", plan_purchase: true });
    });

    test("a second run finds nothing to move (idempotent, J03)", async () => {
        await seedTrashed(`${PREFIX}OLD`, 91);

        expect(await archiveTrashedItems(NOW)).toBe(1);
        expect(await archiveTrashedItems(NOW)).toBe(0);
        expect(await archivedSkus()).toEqual([`${PREFIX}OLD`]);
    });

    test("moves at most one batch per call, in id order", async () => {
        for (const n of [1, 2, 3]) await seedTrashed(`${PREFIX}B${n}`, 120);

        expect(await archiveTrashedItems(NOW, 2)).toBe(2);
        expect(await archivedSkus()).toHaveLength(2);
        expect(await archiveTrashedItems(NOW, 2)).toBe(1);
        expect(await archivedSkus()).toHaveLength(3);
        expect(await liveIds()).toEqual([]);
        expect(ITEM_RETENTION_BATCH).toBe(500);
    });

    test("frees the SKU after archive (BR2)", async () => {
        await seedTrashed(`${PREFIX}SKU`, 91);
        await expect(seedRm(`${PREFIX}SKU`)).rejects.toMatchObject({ statusCode: 409 });

        await archiveTrashedItems(NOW);
        const created = await seedRm(`${PREFIX}SKU`);

        expect(created.sku).toBe(`${PREFIX}SKU`);
        expect(await archivedSkus()).toEqual([`${PREFIX}SKU`]);
    });
});

async function seedTrashedFg(sku: string, daysInTrash: number): Promise<string> {
    const item = await createItem(
        { type: "FG", data: { sku, name: `${PREFIX}Parfum`, category: `${PREFIX}Parfum`, unit: UNIT, size: SIZE, gender: "WOMEN" } },
        ACTOR,
    );
    await prisma.item.update({ where: { id: item.id }, data: { deleted_at: daysAgo(daysInTrash) } });
    return item.id;
}

// BR26, AC42: retention skips an item with a recipe (FG) or a use as component (RM); the rest moves.
describe("item retention: items of a recipe (BR26, AC42)", () => {
    test("AC42 keeps the RM component and the FG item with its recipe after 91 days; a plain RM moves", async () => {
        const component = await seedTrashed(`${PREFIX}FO-AAA`, 91);
        const plain = await seedTrashed(`${PREFIX}OLD-02`, 91);
        const gift = await seedTrashedFg(`${PREFIX}GOR-30`, 91);
        await seedRecipe(gift, [lineOf(component, 1)]);

        const count = await archiveTrashedItems(NOW);

        expect(count).toBe(1);
        expect(await liveIds()).toEqual([`${PREFIX}FO-AAA`, `${PREFIX}GOR-30`]);
        expect(await archivedSkus()).toEqual([`${PREFIX}OLD-02`]);
        expect(await prisma.itemArchive.count({ where: { id: plain } })).toBe(1);
        expect(await prisma.productionRecipeLine.count({ where: { component_item_id: component } })).toBe(1);
        expect(await prisma.productionRecipe.count({ where: { item_id: gift } })).toBe(1);
    });
});

// F2 (BR26, D14): a recipe save that commits while retention waits for the lock is seen; the item is skipped.
describe("item retention: a recipe save during the lock wait (BR26, D14)", () => {
    test("the save holds the RM component and adds a line; retention waits, then skips it without an error", async () => {
        const component = await seedTrashed(`${PREFIX}RACE-K1`, 91);
        const gift = await createItem(
            { type: "FG", data: { sku: `${PREFIX}GS-R`, name: `${PREFIX}Parfum`, category: `${PREFIX}Parfum`, unit: UNIT, size: SIZE, gender: "WOMEN" } },
            ACTOR,
        );
        await seedRecipe(gift.id, []);
        const save = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${component} FOR UPDATE`;
            await tx.productionRecipeLine.create({ data: { recipe_item_id: gift.id, component_item_id: component, quantity: 1 } });
        });
        try {
            const retention = archiveTrashedItems(NOW);
            await waitForLockWaiters(1);
            await save.release();

            expect(await retention).toBe(0);
        } finally {
            await save.release();
        }
        expect(await liveIds()).toEqual([`${PREFIX}GS-R`, `${PREFIX}RACE-K1`]);
        expect(await prisma.productionRecipeLine.count({ where: { component_item_id: component } })).toBe(1);
    });
});

describe("item retention: items with issuance (BR13, AC21, AB7)", () => {
    test("AC21 an item in Trash for 91 days with issuance stays in items; one without moves", async () => {
        const kept = await seedTrashed(`${PREFIX}GOR-30`, 91);
        const moved = await seedTrashed(`${PREFIX}OLD-01`, 91);
        const channel = await prisma.issuanceChannel.create({ data: { code: `${PREFIX}CH`, name: `${PREFIX}Channel`, created_by: ACTOR } });
        await prisma.itemIssuance.create({
            data: { item_id: kept, item_type: "RM", channel_id: channel.id, year: 2026, month: 10, qty: 5, created_by: ACTOR },
        });

        const count = await archiveTrashedItems(NOW);

        expect(count).toBe(1);
        expect(await liveIds()).toEqual([`${PREFIX}GOR-30`]);
        expect(await archivedSkus()).toEqual([`${PREFIX}OLD-01`]);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: kept } })).deleted_at).not.toBeNull();
        expect(await prisma.itemIssuance.count({ where: { item_id: kept } })).toBe(1);
        expect(await prisma.itemArchive.count({ where: { id: moved } })).toBe(1);
    });
});

describe("item retention: purge of the archive (AC11)", () => {
    test("deletes an archive row 366 days old; a row 364 days old stays", async () => {
        await seedArchiveRow(`${PREFIX}A366`, 366);
        await seedArchiveRow(`${PREFIX}A364`, 364);

        const deleted = await purgeItemArchive(NOW);

        expect(deleted).toBe(1);
        expect(await archivedSkus()).toEqual([`${PREFIX}A364`]);
    });

    test("deletes at most one batch per call", async () => {
        for (const n of [1, 2, 3]) await seedArchiveRow(`${PREFIX}P${n}`, 400);

        expect(await purgeItemArchive(NOW, 2)).toBe(2);
        expect(await purgeItemArchive(NOW, 2)).toBe(1);
        expect(await archivedSkus()).toEqual([]);
    });
});

describe("item retention: restore against retention, held-lock race (D14)", () => {
    test("restore first: retention waits, then skips the restored row", async () => {
        const id = await seedTrashed(`${PREFIX}RACE1`, 120);
        // The same write as restoreItem, left uncommitted so the row lock stays.
        const restore = await holdTransaction((tx) => tx.item.updateMany({ where: { id, deleted_at: { not: null } }, data: { deleted_at: null } }));

        const retention = archiveTrashedItems(NOW).then((count) => count);
        await waitForLockWaiter();
        restore.release();
        await restore.done;

        expect(await retention).toBe(0);
        const row = await prisma.item.findUniqueOrThrow({ where: { id } });
        expect(row.deleted_at).toBeNull();
        expect(await archivedSkus()).toEqual([]);
    });

    test("retention first: restore waits, then answers 404", async () => {
        const id = await seedTrashed(`${PREFIX}RACE2`, 120);
        const batch = await holdTransaction((tx) => archiveItemBatch(tx, NOW, ITEM_RETENTION_BATCH));

        const restore = restoreItem("RM", id, ACTOR).then(
            () => ({ ok: true as const }),
            (error: unknown) => ({ ok: false as const, error }),
        );
        await waitForLockWaiter();
        batch.release();
        await batch.done;

        const outcome = await restore;
        expect(outcome.ok).toBe(false);
        expect(outcome.ok ? null : outcome.error).toMatchObject({ statusCode: 404 });
        expect(await liveIds()).toEqual([]);
        expect(await archivedSkus()).toEqual([`${PREFIX}RACE2`]);
    });
});

describe("item retention: job processor (J03)", () => {
    test("archives and purges every batch, releases the lock, and writes one CLEAN log", async () => {
        await seedTrashed(`${PREFIX}OLD`, 91);
        await seedArchiveRow(`${PREFIX}ARC`, 400);

        const result = await processItemRetentionJob(fakeJob, NOW);

        expect(result).toEqual({ archived: 1, purged: 1, markers_purged: 0, skipped: false });
        expect(await archivedSkus()).toEqual([`${PREFIX}OLD`]);
        expect(await redisClient.get(ITEM_RETENTION_LOCK_KEY)).toBeNull();
        const logs = await prisma.loggingActivity.findMany({ where: { email: "system@system.local", activity: "CLEAN", description: { contains: "Retensi item" } } });
        expect(logs).toHaveLength(1);
    });

    test("skips when the lock is held by another run, and leaves that lock alone", async () => {
        await seedTrashed(`${PREFIX}OLD`, 91);
        await redisClient.set(ITEM_RETENTION_LOCK_KEY, "other-run", "EX", 60, "NX");

        const result = await processItemRetentionJob(fakeJob, NOW);

        expect(result).toEqual({ archived: 0, purged: 0, markers_purged: 0, skipped: true });
        expect(await archivedSkus()).toEqual([]);
        expect(await redisClient.get(ITEM_RETENTION_LOCK_KEY)).toBe("other-run");
    });

    test("an empty run moves nothing and writes no log", async () => {
        const result = await processItemRetentionJob(fakeJob, NOW);

        expect(result).toEqual({ archived: 0, purged: 0, markers_purged: 0, skipped: false });
        const logs = await prisma.loggingActivity.count({ where: { email: "system@system.local", description: { contains: "Retensi item" } } });
        expect(logs).toBe(0);
    });
});
