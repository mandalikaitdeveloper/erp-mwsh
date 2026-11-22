import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import type { StockOpnameStatus } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { openStockPeriods, postStockEntries, type StockPostingContext, type StockPostingEntry } from "../../lib/stock-ledger.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";

const ACTOR = "stock-ledger.opname-freeze.test@test.local";
const PREFIX = "SOF-TEST-";
const month = (value: string) => new Date(`${value}-01T00:00:00.000Z`);

const ids = { fg: "", fg2: "", rm: "", frozen: "", free: "", outlet: "" };

async function cleanup() {
    await prisma.stockOpnameItem.deleteMany({ where: { stock_opname: { warehouse: { slug: { startsWith: "sof-test-" } } } } });
    await prisma.stockOpname.deleteMany({ where: { warehouse: { slug: { startsWith: "sof-test-" } } } });
    await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
    await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
}

async function removeFixtures() {
    await cleanup();
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "sof-test-" } } });
    await prisma.outlet.deleteMany({ where: { code: { startsWith: PREFIX } } });
}

beforeAll(async () => {
    await removeFixtures();
    ids.fg = (await prisma.finishGood.create({ data: { code: `${PREFIX}FG`, slug: "sof-test-fg", name: "SOF FG" } })).id;
    ids.fg2 = (await prisma.finishGood.create({ data: { code: `${PREFIX}FG2`, slug: "sof-test-fg2", name: "SOF FG2" } })).id;
    ids.rm = (await prisma.rawMaterial.create({ data: { barcode: `${PREFIX}RM`, slug: "sof-test-rm", name: "SOF RM" } })).id;
    ids.frozen = (await prisma.warehouse.create({ data: { slug: "sof-test-frozen", name: "SOF Frozen", type: ["RAW_MATERIAL", "FINISH_GOODS"] } })).id;
    ids.free = (await prisma.warehouse.create({ data: { slug: "sof-test-free", name: "SOF Free", type: ["RAW_MATERIAL", "FINISH_GOODS"] } })).id;
    ids.outlet = (await prisma.outlet.create({ data: { code: `${PREFIX}OUT`, slug: "sof-test-outlet", name: "SOF Outlet" } })).id;
});

afterEach(cleanup);
afterAll(removeFixtures);

let opnameSeq = 0;
const createOpname = (warehouseId: string, status: StockOpnameStatus = "COUNTING") => {
    opnameSeq += 1;
    return prisma.stockOpname.create({
        data: {
            slug: `sof-test-so-${opnameSeq}-${crypto.randomUUID().slice(0, 8)}`,
            document_number: `SO-999912-${String(opnameSeq).padStart(5, "0")}`,
            warehouse_id: warehouseId,
            status,
            scheduled_on: new Date("2026-11-20T00:00:00.000Z"),
            stock_period: month("2026-11"),
            count_month: status === "PLANNED" ? null : month("2026-11"),
            tolerance_pct: 0,
            pj_account_id: TEST_SUPERADMIN_ID,
            created_by_id: TEST_SUPERADMIN_ID,
            create_idempotency_key: crypto.randomUUID(),
            create_request_hash: "0".repeat(64),
        },
    });
};

const fgEntry = (location_id: string, delta: number, period = "2026-11", entity_id = ids.fg): StockPostingEntry => ({
    entity_type: "FG", entity_id, location_id, stock_condition: "GOOD", period_month: month(period), delta,
});
const context = (extra: Partial<StockPostingContext> = {}): StockPostingContext => ({
    posting_group_id: crypto.randomUUID(), actor: ACTOR, reason: "Freeze test", ...extra,
});
const post = (entries: StockPostingEntry[], ctx: StockPostingContext = context()) =>
    prisma.$transaction((tx) => postStockEntries(tx, entries, ctx));

const fgRow = (location_id: string, period: string, fg_id = ids.fg) =>
    prisma.fGStock.findUnique({ where: { fg_stock_period_unique: { fg_id, location_id, stock_condition: "GOOD", period_month: month(period) } } });

describe("postStockEntries freeze guard (BR9)", () => {
    for (const status of ["COUNTING", "COUNTED", "WAITING_APPROVAL"] as const) {
        test(`refuses a posting into a Warehouse with a ${status} opname and names the Warehouse and the opname number`, async () => {
            const opname = await createOpname(ids.frozen, status);

            await expect(post([fgEntry(ids.frozen, 5)])).rejects.toMatchObject({
                statusCode: 409,
                code: "STOCK_WAREHOUSE_FROZEN",
                message: `SOF Frozen sedang stock opname ${opname.document_number}. Posting stok ditolak sampai opname diposting atau dibatalkan.`,
            });
            expect(await fgRow(ids.frozen, "2026-11")).toBeNull();
            expect(await prisma.stockMovement.count({ where: { created_by: ACTOR } })).toBe(0);
        });
    }

    test("lets the posting of the opname itself pass", async () => {
        const opname = await createOpname(ids.frozen);

        await post([fgEntry(ids.frozen, 5)], context({ stock_opname_id: opname.id }));

        expect((await fgRow(ids.frozen, "2026-11"))?.qty).toBe(5);
    });

    test("refuses the whole posting when only one of its Warehouses is frozen", async () => {
        await createOpname(ids.frozen);

        await expect(post([fgEntry(ids.free, 5), fgEntry(ids.frozen, 5, "2026-11", ids.fg2)]))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
        expect(await fgRow(ids.free, "2026-11")).toBeNull();
    });

    test("does not freeze another Warehouse, a PLANNED, POSTED, or CANCELLED opname, or an outlet", async () => {
        await createOpname(ids.frozen);
        await createOpname(ids.free, "PLANNED");
        await createOpname(ids.free, "POSTED");
        await createOpname(ids.free, "CANCELLED");

        await post([fgEntry(ids.free, 5), fgEntry(ids.outlet, 7, "2026-11", ids.fg2)]);

        expect((await fgRow(ids.free, "2026-11"))?.qty).toBe(5);
        expect((await fgRow(ids.outlet, "2026-11", ids.fg2))?.qty).toBe(7);
    });

    test("passes again after the opname is posted or cancelled", async () => {
        const opname = await createOpname(ids.frozen);
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "CANCELLED" } });

        await post([fgEntry(ids.frozen, 5)]);

        expect((await fgRow(ids.frozen, "2026-11"))?.qty).toBe(5);
    });
});

describe("openStockPeriods", () => {
    test("opens each missing month at the ledger balance with no movement", async () => {
        await prisma.fGStock.create({ data: { fg_id: ids.fg, location_id: ids.free, stock_condition: "GOOD", period_month: month("2026-10"), qty: 40 } });
        await prisma.rMStock.create({ data: { rm_id: ids.rm, location_id: ids.free, stock_condition: "GOOD", period_month: month("2026-11"), qty: "12.50" } });

        const opened = await prisma.$transaction((tx) => openStockPeriods(tx, [
            { entity_type: "FG", entity_id: ids.fg, location_id: ids.free },
            { entity_type: "FG", entity_id: ids.fg2, location_id: ids.free },
            { entity_type: "RM", entity_id: ids.rm, location_id: ids.free },
        ], [month("2026-11"), month("2026-12")], ACTOR));

        expect(opened).toBe(5);
        expect((await fgRow(ids.free, "2026-11"))?.qty).toBe(40);
        expect((await fgRow(ids.free, "2026-12"))?.qty).toBe(40);
        expect((await fgRow(ids.free, "2026-11", ids.fg2))?.qty).toBe(0);
        expect((await fgRow(ids.free, "2026-12", ids.fg2))?.qty).toBe(0);
        const rm = await prisma.rMStock.findMany({ where: { rm_id: ids.rm, location_id: ids.free }, orderBy: { period_month: "asc" } });
        expect(rm.map((row) => [row.period_month.toISOString().slice(0, 7), row.qty.toFixed(2)])).toEqual([["2026-11", "12.50"], ["2026-12", "12.50"]]);
        expect(await prisma.stockMovement.count({ where: { created_by: ACTOR } })).toBe(0);
    });

    test("keeps an existing row and carries a later opened month from the earlier one", async () => {
        await prisma.fGStock.create({ data: { fg_id: ids.fg, location_id: ids.free, stock_condition: "GOOD", period_month: month("2026-11"), qty: 9 } });

        const opened = await prisma.$transaction((tx) => openStockPeriods(tx, [{ entity_type: "FG", entity_id: ids.fg, location_id: ids.free }], [month("2026-11"), month("2026-12")], ACTOR));

        expect(opened).toBe(1);
        expect((await fgRow(ids.free, "2026-11"))?.qty).toBe(9);
        expect((await fgRow(ids.free, "2026-12"))?.qty).toBe(9);
    });

    test("refuses an empty item list or an empty month list", async () => {
        await expect(prisma.$transaction((tx) => openStockPeriods(tx, [], [month("2026-11")], ACTOR))).rejects.toThrow(RangeError);
        await expect(prisma.$transaction((tx) => openStockPeriods(tx, [{ entity_type: "FG", entity_id: ids.fg, location_id: ids.free }], [], ACTOR))).rejects.toThrow(RangeError);
    });

    test("an item that does not exist fails the whole call", async () => {
        await expect(prisma.$transaction((tx) => openStockPeriods(tx, [{ entity_type: "FG", entity_id: crypto.randomUUID(), location_id: ids.free }], [month("2026-11")], ACTOR))).rejects.toThrow(RangeError);
    });
});
