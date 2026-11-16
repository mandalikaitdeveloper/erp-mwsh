import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { Prisma, type MovementEntityType, type StockCondition } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { lockItems } from "../../lib/item-lock.js";
import { lockStockItem, postStockEntries, type StockPostingContext, type StockPostingEntry } from "../../lib/stock-ledger.js";

// T2 of docs/plans/2026-11-15-item-master.md: the ledger posts item_stocks under the item lock (IM4, IM8),
// whole quantities for an FG-role item (IM9), HOLD rules (IM10), negative GOOD only for integration (IM11).
const PREFIX = "slim-";
const ACTOR = "slim@test.local";
const PERIOD = new Date(Date.UTC(2026, 10, 1));
const ids = { fgOnly: "", rmOnly: "", dual: "", standard: "", qc: "" };

async function cleanupPostings() {
    const items = Object.values({ fgOnly: ids.fgOnly, rmOnly: ids.rmOnly, dual: ids.dual }).filter(Boolean);
    await prisma.stockMovement.deleteMany({ where: { item_id: { in: items } } });
    await prisma.itemStock.deleteMany({ where: { item_id: { in: items } } });
}

async function cleanupAll() {
    const items = await prisma.item.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const itemIds = items.map((item) => item.id);
    await prisma.stockMovement.deleteMany({ where: { OR: [{ item_id: { in: itemIds } }, { entity_id: { in: itemIds } }] } });
    await prisma.itemStock.deleteMany({ where: { item_id: { in: itemIds } } });
    await prisma.finishGoodDetail.deleteMany({ where: { item_id: { in: itemIds } } });
    await prisma.rawMaterialDetail.deleteMany({ where: { item_id: { in: itemIds } } });
    await prisma.item.deleteMany({ where: { id: { in: itemIds } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
}

async function createItem(key: string, roles: { fg: boolean; rm: boolean }): Promise<string> {
    const item = await prisma.item.create({ data: { sku: `SLIM-${key.toUpperCase()}`, slug: `${PREFIX}${key}`, name: `SLIM ${key}` } });
    if (roles.fg) await prisma.finishGoodDetail.create({ data: { item_id: item.id } });
    if (roles.rm) await prisma.rawMaterialDetail.create({ data: { item_id: item.id } });
    return item.id;
}

beforeAll(async () => {
    await cleanupAll();
    ids.fgOnly = await createItem("fg", { fg: true, rm: false });
    ids.rmOnly = await createItem("rm", { fg: false, rm: true });
    ids.dual = await createItem("dual", { fg: true, rm: true });
    ids.standard = (await prisma.warehouse.create({ data: { slug: `${PREFIX}std`, name: "SLIM STD", type: ["FINISH_GOODS"] } })).id;
    ids.qc = (await prisma.warehouse.create({ data: { slug: `${PREFIX}qc`, name: "SLIM QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } })).id;
});

afterEach(async () => {
    await cleanupPostings();
    await prisma.rawMaterialDetail.updateMany({ where: { item_id: { in: [ids.rmOnly, ids.dual] } }, data: { removed_at: null } });
});

afterAll(cleanupAll);

const entry = (itemId: string, entityType: MovementEntityType, condition: StockCondition, delta: Prisma.Decimal.Value, location = ids.standard): StockPostingEntry => ({
    entity_type: entityType, entity_id: itemId, location_id: location, stock_condition: condition, period_month: PERIOD, delta,
});

const context = (overrides: Partial<StockPostingContext> = {}): StockPostingContext => ({
    posting_group_id: crypto.randomUUID(), actor: ACTOR, reason: "T2 test", ...overrides,
});

const post = (entries: StockPostingEntry[], ctx = context()) => prisma.$transaction((tx) => postStockEntries(tx, entries, ctx));

async function balance(itemId: string, condition: StockCondition, location = ids.standard): Promise<string | null> {
    const row = await prisma.itemStock.findUnique({
        where: { item_stock_period_unique: { item_id: itemId, location_id: location, stock_condition: condition, period_month: PERIOD } },
    });
    return row ? new Prisma.Decimal(row.qty).toFixed(2) : null;
}

const movementCount = (itemId: string) => prisma.stockMovement.count({ where: { item_id: itemId } });

async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
}

async function waitUntil(done: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

describe("postStockEntries — item_stocks (IM8, IM16)", () => {
    test("posts the balance and the movement on the item, and writes no old stock table", async () => {
        const [fgBefore, rmBefore] = await Promise.all([prisma.fGStock.count(), prisma.rMStock.count()]);

        const [result] = await post([entry(ids.rmOnly, "RM", "GOOD", "12.50")]);

        expect(result!.qty_after.toFixed(2)).toBe("12.50");
        expect(await balance(ids.rmOnly, "GOOD")).toBe("12.50");
        const movement = await prisma.stockMovement.findUniqueOrThrow({ where: { id: result!.movement_id } });
        expect(movement).toMatchObject({ item_id: ids.rmOnly, entity_type: "RM", entity_id: ids.rmOnly, type: "IN" });
        expect([await prisma.fGStock.count(), await prisma.rMStock.count()]).toEqual([fgBefore, rmBefore]);
    });

    test("one item posted from the FG and the RM view shares one balance", async () => {
        await post([entry(ids.dual, "FG", "GOOD", 10)]);

        await post([entry(ids.dual, "RM", "GOOD", -4)]);

        expect(await balance(ids.dual, "GOOD")).toBe("6.00");
    });

    test("an unknown item is refused and nothing is posted", async () => {
        await expect(post([entry("00000000-0000-0000-0000-000000000000", "RM", "GOOD", 1)])).rejects.toThrow("Stock posting entity does not exist");
    });
});

describe("postStockEntries — whole quantity for an FG-role item (IM9)", () => {
    test("AC5: 2.5 on an FG-only item is refused with 422 STOCK_QTY_NOT_WHOLE and nothing is posted", async () => {
        await expect(post([entry(ids.fgOnly, "FG", "GOOD", "2.5")])).rejects.toMatchObject({ statusCode: 422, code: "STOCK_QTY_NOT_WHOLE" });

        expect(await balance(ids.fgOnly, "GOOD")).toBeNull();
        expect(await movementCount(ids.fgOnly)).toBe(0);
    });

    test("a dual-role item posted from the RM view also takes whole quantities", async () => {
        await expect(post([entry(ids.dual, "RM", "GOOD", "0.25")])).rejects.toMatchObject({ statusCode: 422, code: "STOCK_QTY_NOT_WHOLE" });

        expect(await movementCount(ids.dual)).toBe(0);
    });

    test("a whole posting on an FG item and a fractional one on an RM-only item pass", async () => {
        await post([entry(ids.fgOnly, "FG", "GOOD", 3), entry(ids.rmOnly, "RM", "GOOD", "0.75")]);

        expect(await balance(ids.fgOnly, "GOOD")).toBe("3.00");
        expect(await balance(ids.rmOnly, "GOOD")).toBe("0.75");
    });

    test("a refused entry rolls back the other entries of the posting", async () => {
        await expect(post([entry(ids.rmOnly, "RM", "GOOD", 5), entry(ids.fgOnly, "FG", "GOOD", "1.5")]))
            .rejects.toMatchObject({ code: "STOCK_QTY_NOT_WHOLE" });

        expect(await balance(ids.rmOnly, "GOOD")).toBeNull();
    });
});

describe("postStockEntries — HOLD (IM10)", () => {
    test("AC5: HOLD on an FG-only item outside a QC warehouse is refused with 422 STOCK_HOLD_NOT_ALLOWED", async () => {
        await expect(post([entry(ids.fgOnly, "FG", "HOLD", 2)])).rejects.toMatchObject({ statusCode: 422, code: "STOCK_HOLD_NOT_ALLOWED" });

        expect(await balance(ids.fgOnly, "HOLD")).toBeNull();
        expect(await movementCount(ids.fgOnly)).toBe(0);
    });

    test("AC5: HOLD on an FG-only item inside a QC_INCOMING warehouse is accepted (QC posts through the RM view)", async () => {
        await post([entry(ids.fgOnly, "RM", "HOLD", 4, ids.qc)]);

        expect(await balance(ids.fgOnly, "HOLD", ids.qc)).toBe("4.00");
    });

    test("an FG-only HOLD outside a QC warehouse is refused from either view", async () => {
        await expect(post([entry(ids.fgOnly, "RM", "HOLD", 1)])).rejects.toMatchObject({ statusCode: 422, code: "STOCK_HOLD_NOT_ALLOWED" });
    });

    test("the FG view never posts HOLD, even where the item may hold it (stock_movements_fg_condition_check)", async () => {
        await expect(post([entry(ids.fgOnly, "FG", "HOLD", 1, ids.qc)])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });

        expect(await movementCount(ids.fgOnly)).toBe(0);
    });

    test("an item with the RM role takes HOLD in any warehouse", async () => {
        await post([entry(ids.rmOnly, "RM", "HOLD", "1.5"), entry(ids.dual, "RM", "HOLD", 2)]);

        expect(await balance(ids.rmOnly, "HOLD")).toBe("1.50");
        expect(await balance(ids.dual, "HOLD")).toBe("2.00");
    });

    test("an item whose RM role was removed refuses HOLD outside a QC warehouse", async () => {
        await prisma.rawMaterialDetail.update({ where: { item_id: ids.dual }, data: { removed_at: new Date() } });

        await expect(post([entry(ids.dual, "RM", "HOLD", 1)])).rejects.toMatchObject({ statusCode: 422, code: "STOCK_HOLD_NOT_ALLOWED" });
    });

    test("AC6 / AB3: a HOLD posting waits on the item lock of a role removal and then sees the removal (T07)", async () => {
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        // The role removal: item lock (flow.md#locks step 3), then removed_at, committed after the posting waits.
        const removal = prisma.$transaction(async (tx) => {
            await lockItems(tx, [ids.dual]);
            await tx.rawMaterialDetail.update({ where: { item_id: ids.dual }, data: { removed_at: new Date() } });
            taken();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        const posting = prisma.$transaction((tx) => postStockEntries(tx, [entry(ids.dual, "RM", "HOLD", 1)], context()), { timeout: 20_000 })
            .then(() => "posted", (err: unknown) => err);
        await waitUntil(async () => (await lockWaiters()) >= 1);
        release();
        await removal;

        expect(await posting).toMatchObject({ statusCode: 422, code: "STOCK_HOLD_NOT_ALLOWED" });
        const holdOutsideQc = await prisma.itemStock.count({ where: { item_id: ids.dual, stock_condition: "HOLD", location_id: ids.standard } });
        expect(holdOutsideQc).toBe(0);
    }, 30_000);
});

describe("postStockEntries — negative balance (IM11)", () => {
    test("a negative GOOD balance is refused without the integration option", async () => {
        await expect(post([entry(ids.rmOnly, "RM", "GOOD", -1)])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
    });

    test("the integration option allows a negative GOOD balance, never a negative HOLD or REJECT", async () => {
        await post([entry(ids.fgOnly, "FG", "GOOD", -3)], context({ negativeBalance: "allow" }));

        expect(await balance(ids.fgOnly, "GOOD")).toBe("-3.00");
        await expect(post([entry(ids.fgOnly, "FG", "REJECT", -1)], context({ negativeBalance: "allow" })))
            .rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
    });
});

describe("lockStockItem", () => {
    test("locks the item row until the caller commits", async () => {
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await lockStockItem(tx, "FG", ids.fgOnly);
            taken();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        const update = prisma.$executeRaw`UPDATE items SET name = name WHERE id = ${ids.fgOnly}`.then(() => undefined);
        await waitUntil(async () => (await lockWaiters()) >= 1);
        release();

        await Promise.all([holder, update]);
    }, 30_000);
});
