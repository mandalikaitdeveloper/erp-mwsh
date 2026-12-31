import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { lockItemStockItems, lockItemStockWarehouse, postItemStockEntries } from "../../../lib/item-stock-ledger.js";
import * as countService from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import * as planService from "../../../modules/application/warehouse/stock-opname/plan/plan.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { ResponseStockOpnameItemSchema, ResponseStockOpnameSchema, type QueryStockOpnameItemDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { cleanupItemStock, newItem, newScaleWarehouses, newWarehouse, postStock, seedScaleItems, trashItem } from "../stock/stock.fixture.js";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createItemOpnameRow, createPerson, lockWaiters, systemActor, trackResultRows, waitUntil, type Person } from "./fixtures.js";

// "Mulai hitung" of an ITEM opname (BR13, BR58, BR64; AC15, AC34, AC114, AC121, AC123). The snapshot lists the active items of
// the Warehouse type plus every other item with a nonzero balance in any condition, stores the GOOD on hand (Dipesan
// included) as system_qty, sets started_at as the cutoff, and sets no month. Real Postgres; stock enters through the ledger.
// `iost-gfg-sby` plays FG-type gfg-sby and `iost-grm-prd` plays RM-type grm-prd.

const P = "iost-";
const SBY = `${P}gfg-sby`;
const PRD = `${P}grm-prd`;
const all: WarehouseScope = { all: true };
const TX = { maxWait: 20_000, timeout: 30_000 };
const ids = { sby: "", prd: "" };
let pj: Person;
let outsider: Person;

async function cleanup() {
    await cleanupOpnames(P);
    await cleanupItemStock(P);
}

beforeAll(async () => {
    await cleanupRbacFixtures("iost");
    await cleanup();
    pj = await createPerson("iost", "pj", ["warehouse:read", PERM.read, PERM.write]);
    outsider = await createPerson("iost", "out", ["warehouse:read", PERM.read, PERM.write]);
});

afterEach(cleanup);

afterAll(async () => {
    await cleanup();
    await cleanupRbacFixtures("iost");
});

async function warehouses() {
    ids.sby = await newWarehouse({ slug: SBY, name: "IOST Gudang SBY", types: ["FINISH_GOODS"] });
    ids.prd = await newWarehouse({ slug: PRD, name: "IOST Gudang PRD", types: ["RAW_MATERIAL"] });
}

const planned = (warehouseId = ids.sby, scheduledOn = "2026-11-20") =>
    createItemOpnameRow({ warehouseId, pjId: systemActor.id, status: "PLANNED", scheduledOn });
const lines = async (opnameId: string) => {
    const rows = await prisma.stockOpnameItem.findMany({ where: { stock_opname_id: opnameId }, include: { item: { select: { sku: true } } } });
    return Object.fromEntries(rows.map((row) => [row.item?.sku ?? "?", Number(row.system_qty)]));
};
const itemQuery = (over: Partial<QueryStockOpnameItemDTO> = {}): QueryStockOpnameItemDTO =>
    ({ page: 1, take: 100, sortOrder: "asc", uncounted_only: false, outside_only: false, extreme_only: false, ...over });

describe("ITEM start snapshot (BR13, BR58)", () => {
    test("lists the Warehouse type, a nonzero balance of another type or condition, and not an empty or trashed item (AC15)", async () => {
        await warehouses();
        const a = await newItem("FG", `${P}a`, "IOST A");
        const b = await newItem("RM", `${P}b`, "IOST B");
        await newItem("RM", `${P}c`, "IOST C");
        const d = await newItem("RM", `${P}d`, "IOST D");
        const e = await newItem("FG", `${P}e`, "IOST E");
        await postStock(ids.sby, [
            { itemId: a, itemType: "FG", delta: 12 },
            { itemId: b, itemType: "RM", condition: "REJECT", delta: 2 },
            { itemId: d, itemType: "RM", delta: 7 },
        ]);
        await trashItem(e);
        const opname = await planned();

        const detail = await countService.start(opname.slug, systemActor, all);

        expect(ResponseStockOpnameSchema.safeParse(detail).success).toBe(true);
        expect(detail).toMatchObject({ status: "COUNTING", count_round: 1, stock_period: null, count_month: null, summary: { item_count: 3 } });
        expect(await lines(opname.id)).toEqual({ [`${P}a`]: 12, [`${P}b`]: 0, [`${P}d`]: 7 });
    });

    test("an RM item at GOOD 500 is listed with system 500 and an RM item at 0 is not (AC34, start part)", async () => {
        await warehouses();
        const bl = await newItem("RM", `${P}pb10m-bl`, "IOST PB10M-BL");
        await newItem("RM", `${P}pb10m-gg`, "IOST PB10M-GG");
        await postStock(ids.sby, [{ itemId: bl, itemType: "RM", delta: 500 }]);
        const opname = await planned();

        await countService.start(opname.slug, systemActor, all);

        const stored = await lines(opname.id);
        expect(stored[`${P}pb10m-bl`]).toBe(500);
        expect(stored).not.toHaveProperty(`${P}pb10m-gg`);
    });

    test("stores the GOOD on hand with Dipesan included as the system quantity (AC114)", async () => {
        await warehouses();
        const rm = await newItem("RM", `${P}rm-a`, "IOST RM A");
        await postStock(ids.prd, [{ itemId: rm, itemType: "RM", delta: 10 }]);
        await prisma.itemStockBalance.updateMany({ where: { item_id: rm, warehouse_id: ids.prd, stock_condition: "GOOD" }, data: { reserved_qty: 6 } });
        const opname = await planned(ids.prd);

        await countService.start(opname.slug, systemActor, all);

        expect((await lines(opname.id))[`${P}rm-a`]).toBe(10);
    });

    test("an item with only a REJECT balance stores system 0, because only GOOD counts (BR58)", async () => {
        await warehouses();
        const rm = await newItem("RM", `${P}rm-rej`, "IOST RM REJ");
        await postStock(ids.prd, [{ itemId: rm, itemType: "RM", condition: "REJECT", delta: 3 }]);
        const opname = await planned(ids.prd);

        await countService.start(opname.slug, systemActor, all);

        expect((await lines(opname.id))[`${P}rm-rej`]).toBe(0);
    });

    test("sets started_at as the cutoff, count_month stays null, and the period check does not run", async () => {
        await warehouses();
        const cutoff = new Date("2026-12-04T03:00:00.000Z");
        const opname = await planned();

        const detail = await countService.start(opname.slug, systemActor, all, cutoff);

        expect(detail.started_at).toEqual(cutoff);
        expect(detail.count_month).toBeNull();
        const row = await prisma.stockOpname.findUniqueOrThrow({ where: { id: opname.id } });
        expect(row).toMatchObject({ status: "COUNTING", count_round: 1, count_month: null, stock_period: null, started_by_id: systemActor.id });
    });

    test("keeps the date rule and the PJ rule of BR7", async () => {
        await warehouses();
        const future = await planned(ids.sby, "2026-12-31");
        const mine = await planned(ids.prd);
        const dayBefore = new Date("2026-12-30T05:00:00.000Z");

        await expect(countService.start(future.slug, systemActor, all, dayBefore)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_NOT_SCHEDULED" });
        await expect(countService.start(mine.slug, actorOf(outsider), all)).rejects.toMatchObject({ statusCode: 403 });
        await expect(countService.start(mine.slug, systemActor, { all: false, slugs: [SBY] })).rejects.toMatchObject({ statusCode: 404 });
        expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: { in: [future.id, mine.id] } } })).toBe(0);
        expect(await prisma.stockOpname.count({ where: { id: { in: [future.id, mine.id] }, status: "PLANNED" } })).toBe(2);
    });
});

describe("ITEM start: size (D09)", () => {
    test("snapshots 6,000 items in one start, above the bind-value limit of a row-by-row insert", async () => {
        const scale = await newScaleWarehouses(P);
        await seedScaleItems(P, "scale", 6000, scale);
        const opname = await planned(scale.first);

        await countService.start(opname.slug, systemActor, all);

        const stored = await prisma.stockOpnameItem.groupBy({ by: ["system_qty"], where: { stock_opname_id: opname.id }, _count: { _all: true } });
        // 6,000 scale items hold GOOD 10 here; the template item of the fixture has no balance and stores 0.
        expect(stored.map((row) => [Number(row.system_qty), row._count._all]).sort()).toEqual([[0, 1], [10, 6000]]);
    }, 60_000);
});

describe("ITEM start: one active opname (BR6, AC121)", () => {
    test("a second start at the same Warehouse is refused and writes no line", async () => {
        await warehouses();
        const item = await newItem("FG", `${P}fg-a`, "IOST FG A");
        await postStock(ids.sby, [{ itemId: item, itemType: "FG", delta: 5 }]);
        const first = await planned();
        const second = await planned();
        await countService.start(first.slug, systemActor, all);

        await expect(countService.start(second.slug, systemActor, all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_ACTIVE_EXISTS" });

        expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: second.id } })).toBe(0);
        expect((await prisma.stockOpname.findUniqueOrThrow({ where: { id: second.id } })).status).toBe("PLANNED");
    });

    test("two parallel starts at one Warehouse give one COUNTING opname and one refusal with no line (T07)", async () => {
        await warehouses();
        const item = await newItem("FG", `${P}par`, "IOST PAR");
        await postStock(ids.sby, [{ itemId: item, itemType: "FG", delta: 3 }]);
        const first = await planned();
        const second = await planned();

        const results = await Promise.allSettled([countService.start(first.slug, systemActor, all), countService.start(second.slug, systemActor, all)]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const refused = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(refused?.reason).toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_ACTIVE_EXISTS" });
        const rows = await prisma.stockOpname.findMany({ where: { id: { in: [first.id, second.id] } }, include: { _count: { select: { items: true } } } });
        expect(rows.filter((row) => row.status === "COUNTING").map((row) => row._count.items)).toEqual([1]);
        expect(rows.filter((row) => row.status === "PLANNED").map((row) => row._count.items)).toEqual([0]);
    });

    test("a start answers 409 for an opname that is not PLANNED", async () => {
        await warehouses();
        const opname = await planned();
        await countService.start(opname.slug, systemActor, all);

        await expect(countService.start(opname.slug, systemActor, all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
    });
});

describe("ITEM start: held-lock race with a ledger writer (AB3, T07)", () => {
    test("a posting that holds the Warehouse lock commits first and is in the snapshot", async () => {
        await warehouses();
        const item = await newItem("FG", `${P}race`, "IOST RACE");
        await postStock(ids.sby, [{ itemId: item, itemType: "FG", delta: 12 }]);
        const opname = await planned();
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let posted!: () => void;
        const postedSignal = new Promise<void>((resolve) => { posted = resolve; });
        const writer = prisma.$transaction(async (tx) => {
            await lockItemStockWarehouse(tx, ids.sby);
            await lockItemStockItems(tx, [item]);
            await postItemStockEntries(tx, [{ item_id: item, item_type: "FG", warehouse_id: ids.sby, stock_condition: "GOOD", delta: 5 }], {
                posting_group_id: randomUUID(), actor: "iost@test.local", reason: "Uji race",
            });
            posted();
            await gate;
        }, TX);
        try {
            await postedSignal;
            const waiting = await lockWaiters();

            const starting = countService.start(opname.slug, systemActor, all);
            await waitUntil(async () => (await lockWaiters()) > waiting);
            release();
            await writer;
            await starting;
        } finally {
            // A failed run must not leave the writer transaction open with its locks.
            release();
            await writer.catch(() => undefined);
        }

        expect((await lines(opname.id))[`${P}race`]).toBe(17);
    });

    test("the cutoff started_at is read after the Warehouse lock: it is not before the created_at of a movement that committed first (BR58)", async () => {
        await warehouses();
        const item = await newItem("FG", `${P}cutoff`, "IOST CUTOFF");
        await postStock(ids.sby, [{ itemId: item, itemType: "FG", delta: 12 }]);
        const opname = await planned();
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let locked!: () => void;
        const lockedSignal = new Promise<void>((resolve) => { locked = resolve; });
        // The writer takes the Warehouse lock first, waits until the start is queued behind it, and only then writes its
        // movement. Its created_at is therefore later than the moment the start was called.
        const writer = prisma.$transaction(async (tx) => {
            await lockItemStockWarehouse(tx, ids.sby);
            await lockItemStockItems(tx, [item]);
            locked();
            await gate;
            await postItemStockEntries(tx, [{ item_id: item, item_type: "FG", warehouse_id: ids.sby, stock_condition: "GOOD", delta: 5 }], {
                posting_group_id: randomUUID(), actor: "iost@test.local", reason: "Uji cutoff",
            });
        }, TX);
        try {
            await lockedSignal;
            const waiting = await lockWaiters();

            const starting = countService.start(opname.slug, systemActor, all);
            await waitUntil(async () => (await lockWaiters()) > waiting);
            // The movement is written at least 20 ms after the start call: a cutoff read before the lock cannot reach it.
            await Bun.sleep(20);
            release();
            await writer;
            const detail = await starting;

            const last = await prisma.itemStockMovement.findFirstOrThrow({ where: { item_id: item, warehouse_id: ids.sby }, orderBy: { created_at: "desc" } });
            expect(detail.started_at).not.toBeNull();
            expect(detail.started_at!.getTime()).toBeGreaterThanOrEqual(last.created_at.getTime());
            expect((await lines(opname.id))[`${P}cutoff`]).toBe(17);
        } finally {
            release();
            await writer.catch(() => undefined);
        }
    });

    test("after the start, a ledger writer at the Warehouse is refused", async () => {
        await warehouses();
        const item = await newItem("FG", `${P}after`, "IOST AFTER");
        await postStock(ids.sby, [{ itemId: item, itemType: "FG", delta: 12 }]);
        const opname = await planned();
        await countService.start(opname.slug, systemActor, all);

        await expect(postStock(ids.sby, [{ itemId: item, itemType: "FG", delta: 1 }])).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
    });
});

describe("ITEM opname reads: group order and the blind count (BR64, BR10, AC123)", () => {
    async function seedGroupItems() {
        await warehouses();
        const sak50 = await newItem("FG", `${P}sak-50`, "Sakura", { category: "Parfum", size: 50 });
        const sak2 = await newItem("FG", `${P}sak-2`, "Sakura", { category: "Parfum", size: 2 });
        const alp30 = await newItem("FG", `${P}alp-30`, "Alpha", { category: "Parfum", size: 30 });
        const botol = await newItem("RM", `${P}botol-30`, "Botol 30", { category: "Botol" });
        await postStock(ids.sby, [
            { itemId: sak50, itemType: "FG", delta: 4 },
            { itemId: sak2, itemType: "FG", delta: 9 },
            { itemId: alp30, itemType: "FG", delta: 3 },
            { itemId: botol, itemType: "RM", delta: 7 },
        ]);
        const opname = await planned();
        await countService.start(opname.slug, systemActor, all);
        return opname;
    }
    const skus = (page: { items: Array<{ sku?: string }> }) => page.items.map((item) => item.sku);

    test("lists the lines by group: FG by name, Forecast rank, size, then the RM line (AC123)", async () => {
        const opname = await seedGroupItems();

        const page = await planService.listItems(opname.slug, itemQuery(), all);

        expect(skus(page)).toEqual([`${P}alp-30`, `${P}sak-50`, `${P}sak-2`, `${P}botol-30`]);
        expect(page.total).toBe(4);
        expect(page.items.every((item) => ResponseStockOpnameItemSchema.safeParse(item).success)).toBe(true);
        expect(page.items[0]).toMatchObject({ item_type: "FG", sku: `${P}alp-30`, name: "Alpha" });
        expect(page.items[0]).not.toHaveProperty("entity_type");
        expect(page.items[0]).not.toHaveProperty("code");
    });

    test("sortBy group, sku, and name each apply, and sortOrder desc flips the group key", async () => {
        const opname = await seedGroupItems();

        expect(skus(await planService.listItems(opname.slug, itemQuery({ sortBy: "group" }), all))).toEqual([`${P}alp-30`, `${P}sak-50`, `${P}sak-2`, `${P}botol-30`]);
        expect(skus(await planService.listItems(opname.slug, itemQuery({ sortBy: "group", sortOrder: "desc" }), all))).toEqual([`${P}sak-50`, `${P}sak-2`, `${P}alp-30`, `${P}botol-30`]);
        expect(skus(await planService.listItems(opname.slug, itemQuery({ sortBy: "sku" }), all))).toEqual([`${P}alp-30`, `${P}botol-30`, `${P}sak-2`, `${P}sak-50`]);
        expect(skus(await planService.listItems(opname.slug, itemQuery({ sortBy: "name", sortOrder: "desc" }), all))).toEqual([`${P}sak-2`, `${P}sak-50`, `${P}botol-30`, `${P}alp-30`]);
    });

    test("searches by SKU or name, filters uncounted, and pages with a total beyond the end", async () => {
        const opname = await seedGroupItems();
        const botol = await prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: opname.id, item: { sku: `${P}botol-30` } } });
        await prisma.stockOpnameItem.update({ where: { id: botol.id }, data: { counted_qty: 7 } });

        expect(skus(await planService.listItems(opname.slug, itemQuery({ search: "sakura" }), all))).toEqual([`${P}sak-50`, `${P}sak-2`]);
        expect(skus(await planService.listItems(opname.slug, itemQuery({ search: `${P}BOTOL` }), all))).toEqual([`${P}botol-30`]);
        expect((await planService.listItems(opname.slug, itemQuery({ uncounted_only: true }), all)).total).toBe(3);
        expect(await planService.listItems(opname.slug, itemQuery({ take: 2, page: 2 }), all)).toMatchObject({ total: 4, page: 2, items: [{ sku: `${P}sak-2` }, { sku: `${P}botol-30` }] });
        expect(await planService.listItems(opname.slug, itemQuery({ take: 2, page: 9 }), all)).toMatchObject({ total: 4, items: [] });
        expect((await planService.listItems(opname.slug, itemQuery({ search: "%" }), all)).total).toBe(0);
    });

    test("masks system_qty, difference, percent, tolerance, and initial_counted_qty in the first count (BR10, L414)", async () => {
        const opname = await seedGroupItems();
        await prisma.stockOpnameItem.updateMany({ where: { stock_opname_id: opname.id }, data: { counted_qty: 5, initial_counted_qty: 5 } });

        const page = await planService.listItems(opname.slug, itemQuery({ outside_only: true }), all);
        const detail = await planService.detail(opname.slug, all, systemActor);

        expect(page.total).toBe(4);
        for (const item of page.items) {
            expect(item).toMatchObject({ counted_qty: 5, system_qty: null, difference: null, difference_pct: null, within_tolerance: null, initial_counted_qty: null });
        }
        expect(detail.summary).toMatchObject({ item_count: 4, counted_count: 4, outside_count: null, accuracy_pct: null });
    });

    test("shows the result and the initial count once the first count ended, and filters outside_only and difference_pct in group order", async () => {
        const opname = await seedGroupItems();
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "COUNTED", finished_at: new Date(), tolerance_pct: 2 } });
        const counts = { [`${P}alp-30`]: 3, [`${P}sak-50`]: 6, [`${P}sak-2`]: 9, [`${P}botol-30`]: 7 };
        for (const [sku, qty] of Object.entries(counts)) {
            await prisma.stockOpnameItem.updateMany({ where: { stock_opname_id: opname.id, item: { sku } }, data: { counted_qty: qty, initial_counted_qty: qty } });
        }

        const full = await planService.listItems(opname.slug, itemQuery(), all);
        const outside = await planService.listItems(opname.slug, itemQuery({ outside_only: true }), all);
        const byPct = await planService.listItems(opname.slug, itemQuery({ sortBy: "difference_pct", sortOrder: "desc" }), all);

        expect(full.items[1]).toMatchObject({ sku: `${P}sak-50`, system_qty: 4, counted_qty: 6, initial_counted_qty: 6, difference: 2, difference_pct: 50, within_tolerance: false });
        expect(skus(outside)).toEqual([`${P}sak-50`]);
        expect(outside.total).toBe(1);
        expect(skus(byPct)[0]).toBe(`${P}sak-50`);
        expect(byPct.total).toBe(4);
    });
});

// B4-F1 (S22): outside_only and the percent sort filter and sort in SQL before LIMIT and OFFSET. The reference below is the old
// in-memory rule: every line in group order, filtered by the shared `within_tolerance`, a stable sort by percent (an undefined
// percent counts as the largest), then the page. It reads the lines through the SQL paths that did not change.
describe("ITEM opname reads: outside_only and difference_pct in SQL (B4-F1)", () => {
    // [kind, sku, system, counted]: whole numbers for FG, two decimals for RM. Ties, system 0, an uncounted line, exact lines,
    // the tolerance edge, and half-up rounding of a percent with a third decimal 5 (0.2 / 160 = 0.125%).
    const MIXED: Array<["FG" | "RM", string, number, number | null]> = [
        ["FG", "fg-a", 200, 196], ["FG", "fg-b", 200, 195], ["FG", "fg-c", 0, 5], ["FG", "fg-d", 0, 0], ["FG", "fg-e", 10, null],
        ["FG", "fg-f", 10, 10], ["FG", "fg-g", 4, 6], ["FG", "fg-h", 10, 15], ["FG", "fg-i", 200, 300], ["FG", "fg-j", 10, 5],
        ["RM", "rm-a", 3, 3.06], ["RM", "rm-b", 4, 4.09], ["RM", "rm-c", 160, 160.2], ["RM", "rm-d", 160, 159.8], ["RM", "rm-e", 0, null],
    ];

    async function seedMixed(tolerance: number) {
        await warehouses();
        const created = await Promise.all(MIXED.map(async ([kind, sku, system, counted]) => ({
            itemId: await newItem(kind, `${P}${sku}`, `IOST ${sku.toUpperCase()}`), itemType: kind, systemQty: system, countedQty: counted,
        })));
        return createItemOpnameRow({
            warehouseId: ids.sby, pjId: systemActor.id, status: "COUNTED", tolerance, finishedAt: new Date(), lines: created,
        });
    }

    const skus = (page: { items: Array<{ sku?: string }> }) => page.items.map((item) => item.sku);

    async function reference(slug: string, query: QueryStockOpnameItemDTO) {
        const ranked = query.sortBy === "difference_pct";
        const base = await planService.listItems(slug, { ...query, outside_only: false, sortBy: ranked ? "group" : query.sortBy, sortOrder: ranked ? "asc" : query.sortOrder, page: 1, take: 100 }, all);
        const selected = base.items.filter((line) => !query.outside_only || (line.counted_qty !== null && line.within_tolerance === false));
        if (ranked) {
            const direction = query.sortOrder === "desc" ? -1 : 1;
            const pct = (value: number | null) => value ?? Number.POSITIVE_INFINITY;
            selected.sort((left, right) => direction * (pct(left.difference_pct) - pct(right.difference_pct)));
        }
        const skip = (query.page - 1) * query.take;
        return { items: selected.slice(skip, skip + query.take), total: selected.length };
    }

    test("gives the same lines, order, and total as the in-memory rule for every filter, sort, tolerance, and page", async () => {
        const opname = await seedMixed(0);
        for (const tolerance of [0, 0.12, 0.13, 2]) {
            await prisma.stockOpname.update({ where: { id: opname.id }, data: { tolerance_pct: tolerance } });
            for (const outside_only of [false, true]) {
                for (const sortBy of ["group", "sku", "name", "difference_pct"] as const) {
                    for (const sortOrder of ["asc", "desc"] as const) {
                        for (const [page, take] of [[1, 100], [1, 4], [2, 4], [4, 4], [9, 4]] as const) {
                            const query = itemQuery({ outside_only, sortBy, sortOrder, page, take });

                            const actual = await planService.listItems(opname.slug, query, all);

                            const expected = await reference(opname.slug, query);
                            expect({ tolerance, query, skus: skus(actual), total: actual.total }).toEqual({ tolerance, query, skus: skus(expected), total: expected.total });
                            expect(actual.items).toEqual(expected.items);
                        }
                    }
                }
            }
        }
    }, 120_000);

    test("applies the search and uncounted_only together with outside_only and the percent sort", async () => {
        const opname = await seedMixed(2);

        for (const query of [
            itemQuery({ outside_only: true, search: "rm-", sortBy: "difference_pct", sortOrder: "desc" }),
            itemQuery({ sortBy: "difference_pct", uncounted_only: true }),
            itemQuery({ outside_only: true, uncounted_only: true }),
        ]) {
            const actual = await planService.listItems(opname.slug, query, all);

            const expected = await reference(opname.slug, query);
            expect({ skus: skus(actual), total: actual.total }).toEqual({ skus: skus(expected), total: expected.total });
        }
    });

    test("puts the largest percent first on desc, an undefined percent counts as the largest, and ties keep the group order", async () => {
        const opname = await seedMixed(2);

        const desc = await planService.listItems(opname.slug, itemQuery({ sortBy: "difference_pct", sortOrder: "desc", outside_only: true }), all);
        const asc = await planService.listItems(opname.slug, itemQuery({ sortBy: "difference_pct", sortOrder: "asc", outside_only: true }), all);

        // fg-c has system 0 and count 5: no percent, outside. The +50% lines (fg-g, fg-h, fg-i) tie and keep the group order.
        expect(desc.items[0]).toMatchObject({ sku: `${P}fg-c`, difference_pct: null, within_tolerance: false });
        expect(asc.items.at(-1)).toMatchObject({ sku: `${P}fg-c`, difference_pct: null });
        expect(asc.items.map((line) => line.difference_pct)).toEqual([-50, -2.5, 2.25, 50, 50, 50, null]);
        expect(asc.items.filter((line) => line.difference_pct === 50).map((line) => line.sku))
            .toEqual((await planService.listItems(opname.slug, itemQuery({ sortBy: "group" }), all)).items.filter((line) => line.difference_pct === 50).map((line) => line.sku));
    });

    test("loads only the requested page: no statement returns more rows than take", async () => {
        const opname = await seedMixed(2);
        const tracker = trackResultRows();
        const { sizes } = tracker;
        try {
            const outside = await planService.listItems(opname.slug, itemQuery({ outside_only: true, take: 2 }), all);
            const byPct = await planService.listItems(opname.slug, itemQuery({ sortBy: "difference_pct", take: 2 }), all);

            expect(outside.items).toHaveLength(2);
            expect(outside.total).toBeGreaterThan(2);
            expect(byPct.items).toHaveLength(2);
            expect(byPct.total).toBe(MIXED.length);
            expect(sizes.length).toBeGreaterThan(0);
            expect(Math.max(...sizes)).toBeLessThanOrEqual(2);
        } finally {
            tracker.stop();
        }
    });

    test("keeps the blind count: outside_only and the percent sort are ignored while the result is hidden", async () => {
        const opname = await seedMixed(2);
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "COUNTING", finished_at: null, count_round: 1 } });

        const page = await planService.listItems(opname.slug, itemQuery({ outside_only: true, sortBy: "difference_pct", sortOrder: "desc" }), all);
        const group = await planService.listItems(opname.slug, itemQuery({ sortBy: "group", sortOrder: "desc" }), all);

        expect(page.total).toBe(MIXED.length);
        expect(skus(page)).toEqual(skus(group));
        for (const line of page.items) expect(line).toMatchObject({ system_qty: null, difference: null, difference_pct: null, within_tolerance: null });
    });
});
