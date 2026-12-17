import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as ledger from "../../../lib/item-stock-ledger.js";
import { runApply, STAGES } from "../../../../scripts/item-migration/apply.js";
import { checkPreconditions } from "../../../../scripts/item-migration/preconditions.js";
import { stockStage } from "../../../../scripts/item-migration/stage-stock.js";
import type { Stage } from "../../../../scripts/item-migration/stage.js";
import { createFgStock, createRmStock, createWarehouse, cutoverMonthDate } from "./legacy-fixture.js";
import { itemBySku, resetApplyWorld, seedFg, seedPair, seedRm } from "./apply-fixture.js";
import { seedFgKeyRows, seedRmKeyRows } from "./key-table-fixture.js";

beforeEach(resetApplyWorld);
afterEach(resetApplyWorld);

/** The month before the cutover month, as a UTC midnight Date (an older monthly snapshot of the legacy tables). */
async function previousMonthDate(): Promise<Date> {
    const cutover = await cutoverMonthDate();
    return new Date(Date.UTC(cutover.getUTCFullYear(), cutover.getUTCMonth() - 1, 1));
}

const lines = (result: { lines: string[] }): string => result.lines.join("\n");

async function balancesOf(itemId: string) {
    return prisma.itemStockBalance.findMany({ where: { item_id: itemId }, orderBy: [{ stock_condition: "asc" }] });
}

describe("runApply stage 5: opening stock (BR9)", () => {
    test("AC3: an FG and its paired RM item hold the RM stock of 40 GOOD at the Warehouse", async () => {
        const { rm } = await seedPair("A30-GOR");
        const warehouse = await createWarehouse();
        await createRmStock(rm.id, warehouse, 40, await cutoverMonthDate());

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const item = (await itemBySku("A30-GOR"))!;
        expect(item.type).toBe("FG");
        const balances = await balancesOf(item.id);
        expect(balances).toHaveLength(1);
        expect(balances[0]).toMatchObject({ warehouse_id: warehouse, outlet_id: null, stock_condition: "GOOD" });
        expect(Number(balances[0]!.qty)).toBe(40);
    });

    test("a paired FG row and RM row on one key add up in one movement", async () => {
        const { fg, rm } = await seedPair("A30-GOR");
        const warehouse = await createWarehouse();
        const month = await cutoverMonthDate();
        await createFgStock(fg.id, warehouse, 10, month);
        await createRmStock(rm.id, warehouse, 40, month);

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const item = (await itemBySku("A30-GOR"))!;
        const movements = await prisma.itemStockMovement.findMany({ where: { item_id: item.id } });
        expect(movements).toHaveLength(1);
        expect(Number(movements[0]!.qty)).toBe(50);
        expect(result.report.control_totals).toContainEqual({ name: `stock_qty:${warehouse}:GOOD`, source: "50.00", target: "50.00" });
    });

    test("AC14: only the cutover month is posted, as one IN movement with the reason Migrasi saldo", async () => {
        const gor = await seedFg("GOR-30");
        const warehouse = await createWarehouse();
        await createFgStock(gor.id, warehouse, 30, await previousMonthDate());
        await createFgStock(gor.id, warehouse, 12, await cutoverMonthDate());

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const item = (await itemBySku("GOR-30"))!;
        const balances = await balancesOf(item.id);
        expect(balances).toHaveLength(1);
        expect(Number(balances[0]!.qty)).toBe(12);
        const movements = await prisma.itemStockMovement.findMany({ where: { item_id: item.id } });
        expect(movements).toHaveLength(1);
        expect(movements[0]).toMatchObject({
            movement_type: "IN", reason: "Migrasi saldo", actor: "system:item-migration", warehouse_id: warehouse, stock_condition: "GOOD", item_type: "FG",
        });
        expect(Number(movements[0]!.qty)).toBe(12);
        expect(Number(movements[0]!.qty_before)).toBe(0);
        expect(Number(movements[0]!.qty_after)).toBe(12);
    });

    test("AC15: a zero balance posts no movement for that pair", async () => {
        const botol = await seedRm("BTL-30");
        const warehouse = await createWarehouse();
        await createRmStock(botol.id, warehouse, 0, await cutoverMonthDate());

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        expect(await prisma.itemStockMovement.count()).toBe(0);
        expect(await prisma.itemStockBalance.count()).toBe(0);
    });

    test("AC16: a negative FG GOOD balance refuses the run and lists the row; nothing is written", async () => {
        const gor = await seedFg("GOR-30");
        const warehouse = await createWarehouse();
        await createFgStock(gor.id, warehouse, -5, await cutoverMonthDate());

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(lines(result)).toContain(`Saldo negatif: GOR-30 ${warehouse} GOOD`);
        expect(await prisma.item.count()).toBe(0);
        expect(await prisma.itemStockMovement.count()).toBe(0);
    });

    test("every movement of a run shares one posting group; the condition and the location kind are kept", async () => {
        const gor = await seedFg("GOR-30");
        const botol = await seedRm("BTL-30");
        const warehouseA = await createWarehouse();
        const warehouseB = await createWarehouse();
        const outlet = await prisma.outlet.create({ data: { code: `IMIG-${crypto.randomUUID().slice(0, 8)}`, slug: `imig-${crypto.randomUUID()}`, name: "IMIG outlet" } });
        try {
            const month = await cutoverMonthDate();
            await createFgStock(gor.id, warehouseA, 7, month, "GOOD");
            await createFgStock(gor.id, warehouseA, 3, month, "REJECT");
            await createFgStock(gor.id, outlet.id, 4, month, "GOOD");
            await createRmStock(botol.id, warehouseB, 2.5, month, "HOLD");

            const result = await runApply(prisma, { mapping: null });

            expect(result.exitCode).toBe(0);
            const movements = await prisma.itemStockMovement.findMany();
            expect(movements).toHaveLength(4);
            expect(new Set(movements.map((movement) => movement.posting_group_id)).size).toBe(1);
            const gorItem = (await itemBySku("GOR-30"))!;
            const botolItem = (await itemBySku("BTL-30"))!;
            const key = (row: { item_id: string; warehouse_id: string | null; outlet_id: string | null; stock_condition: string; qty: unknown }) =>
                [row.item_id, row.warehouse_id, row.outlet_id, row.stock_condition, Number(row.qty)];
            expect((await prisma.itemStockBalance.findMany()).map(key).sort()).toEqual([
                [gorItem.id, warehouseA, null, "GOOD", 7], [gorItem.id, warehouseA, null, "REJECT", 3],
                [gorItem.id, null, outlet.id, "GOOD", 4], [botolItem.id, warehouseB, null, "HOLD", 2.5],
            ].sort());
        } finally {
            await resetApplyWorld();
            await prisma.outlet.delete({ where: { id: outlet.id } });
        }
    });

    test("one activity log row per run", async () => {
        const gor = await seedFg("GOR-30");
        await createFgStock(gor.id, await createWarehouse(), 5, await cutoverMonthDate());

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        expect(await prisma.loggingActivity.count({ where: { email: "system:item-migration" } })).toBe(1);
    });

    test("N4: the ledger locks run once, before the posting: Warehouses by id, then outlets, then items", async () => {
        const gor = await seedFg("GOR-30");
        const warehouses = [await createWarehouse(), await createWarehouse()];
        const month = await cutoverMonthDate();
        for (const warehouse of warehouses) await createFgStock(gor.id, warehouse, 5, month);
        const warehouseSpy = spyOn(ledger, "lockItemStockWarehouse");
        const outletSpy = spyOn(ledger, "lockItemStockOutlets");
        const itemSpy = spyOn(ledger, "lockItemStockItems");
        const postSpy = spyOn(ledger, "postItemStockEntries");
        const spies = [warehouseSpy, outletSpy, itemSpy, postSpy];
        for (const spy of spies) spy.mockClear();
        const names = ["warehouse", "outlet", "item", "post"];
        try {
            const result = await runApply(prisma, { mapping: null });

            expect(result.exitCode).toBe(0);
            const ordered = spies
                .flatMap((spy, index) => spy.mock.invocationCallOrder.map((order, call) => ({ order, name: names[index]!, args: spy.mock.calls[call]! })))
                .sort((a, b) => a.order - b.order);
            expect(ordered.map((call) => call.name)).toEqual(["warehouse", "warehouse", "outlet", "item", "post"]);
            const lockedWarehouses = ordered.filter((call) => call.name === "warehouse").map((call) => call.args[1] as string);
            expect(lockedWarehouses).toEqual([...warehouses].sort());
        } finally {
            for (const spy of [warehouseSpy, outletSpy, itemSpy, postSpy]) spy.mockRestore();
        }
    });
});

describe("runApply stage 5: control totals and rollback (BR13)", () => {
    test("AC23: the report shows the item counts and equal stock sums per location and condition", async () => {
        await seedFg("GOR-30");
        const gor = (await prisma.finishGood.findFirst({ where: { code: "GOR-30" } }))!;
        const { fg, rm } = await seedPair("A30-GOR");
        const botol = await seedRm("BTL-30");
        const extra = await seedRm("ALK-96");
        const warehouse = await createWarehouse();
        const other = await createWarehouse();
        const month = await cutoverMonthDate();
        await createFgStock(gor.id, warehouse, 12, month);
        await createFgStock(fg.id, warehouse, 10, month);
        await createRmStock(rm.id, warehouse, 40, month);
        await createRmStock(botol.id, other, 7.5, month);
        await createRmStock(extra.id, other, 2.25, month, "HOLD");

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        expect(result.report.counts).toMatchObject({ items: 4, items_fg: 2, items_rm: 2 });
        expect(result.report.control_totals).toContainEqual({ name: "stock_rows", source: "4", target: "4" });
        expect(result.report.control_totals).toContainEqual({ name: `stock_qty:${warehouse}:GOOD`, source: "62.00", target: "62.00" });
        expect(result.report.control_totals).toContainEqual({ name: `stock_qty:${other}:GOOD`, source: "7.50", target: "7.50" });
        expect(result.report.control_totals).toContainEqual({ name: `stock_qty:${other}:HOLD`, source: "2.25", target: "2.25" });
    });

    test("AB5: a source sum that differs from item_stock_balances refuses the run and rolls back", async () => {
        const gor = await seedFg("GOR-30");
        const warehouse = await createWarehouse();
        await createFgStock(gor.id, warehouse, 12, await cutoverMonthDate());
        // Stands for a double sum: the legacy source and the target no longer agree once the stock stage ran.
        const inflate: Stage = {
            name: "test-inflate",
            run: async ({ tx }) => {
                await tx.$executeRaw`UPDATE fg_stocks SET qty = qty + 1 WHERE location_id = ${warehouse}`;
            },
            totals: async () => [],
        };

        const result = await runApply(prisma, { mapping: null, stages: [...STAGES, inflate] });

        expect(result.exitCode).toBe(1);
        expect(lines(result)).toContain("ROLLBACK");
        expect(lines(result)).toContain(`stock_qty:${warehouse}:GOOD`);
        expect(await prisma.item.count()).toBe(0);
        expect(await prisma.itemStockMovement.count()).toBe(0);
        expect(await prisma.itemStockBalance.count()).toBe(0);
        expect(Number((await prisma.fGStock.findFirst({ where: { location_id: warehouse } }))!.qty)).toBe(12);
    });

    test("AC22 and AB2: a failure in the stock stage leaves no item, supplier, recipe, issuance, stock, or item_id value", async () => {
        const gor = await seedFg("GOR-30");
        const reference = await seedFg("REF-30");
        const botol = await seedRm("BTL-30");
        await seedFgKeyRows(gor.id, { referenceFgId: reference.id, anchorRmId: botol.id });
        await seedRmKeyRows(botol.id);
        const warehouse = await createWarehouse();
        await createFgStock(gor.id, warehouse, 12, await cutoverMonthDate());
        const original = stockStage.run.bind(stockStage);
        const spy = spyOn(stockStage, "run").mockImplementation(async (context) => {
            await original(context);
            expect(await context.tx.itemStockMovement.count()).toBe(1);
            throw new Error("database failure in the stock stage");
        });
        try {
            await expect(runApply(prisma, { mapping: null })).rejects.toThrow("database failure in the stock stage");
        } finally {
            spy.mockRestore();
        }

        expect(await prisma.item.count()).toBe(0);
        expect(await prisma.itemCategory.count()).toBe(0);
        expect(await prisma.itemSupplier.count()).toBe(0);
        expect(await prisma.productionRecipe.count()).toBe(0);
        expect(await prisma.itemIssuance.count()).toBe(0);
        expect(await prisma.itemStockBalance.count()).toBe(0);
        expect(await prisma.itemStockMovement.count()).toBe(0);
        // The precondition list reads every item-world table and every ADR 0029 `item_id` column: empty means untouched.
        expect(await checkPreconditions(prisma)).toEqual([]);
    });

    test("AB1: a second --apply refuses; item_stock_balances and item_stock_movements stay unchanged", async () => {
        const gor = await seedFg("GOR-30");
        await createFgStock(gor.id, await createWarehouse(), 12, await cutoverMonthDate());
        const first = await runApply(prisma, { mapping: null });
        expect(first.exitCode).toBe(0);
        const before = [await prisma.itemStockBalance.findMany({ orderBy: { id: "asc" } }), await prisma.itemStockMovement.findMany({ orderBy: { id: "asc" } })];

        const second = await runApply(prisma, { mapping: null });

        expect(second.exitCode).toBe(1);
        expect(lines(second)).toContain("Tabel item sudah berisi");
        expect([await prisma.itemStockBalance.findMany({ orderBy: { id: "asc" } }), await prisma.itemStockMovement.findMany({ orderBy: { id: "asc" } })]).toEqual(before);
    });
});
