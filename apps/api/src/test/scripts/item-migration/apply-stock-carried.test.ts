import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { runApply } from "../../../../scripts/item-migration/apply.js";
import { runDryRun } from "../../../../scripts/item-migration/index.js";
import { createFgStock, createRmStock, createWarehouse, cutoverMonthDate } from "./legacy-fixture.js";
import { itemBySku, resetApplyWorld, seedFg, seedPair, seedRm } from "./apply-fixture.js";

beforeEach(resetApplyWorld);
afterEach(resetApplyWorld);

/** The month `back` months before the cutover month, as a UTC midnight Date. */
async function monthsBefore(back: number): Promise<Date> {
    const cutover = await cutoverMonthDate();
    return new Date(Date.UTC(cutover.getUTCFullYear(), cutover.getUTCMonth() - back, 1));
}

const lines = (result: { lines: string[] }): string => result.lines.join("\n");

describe("runApply stage 5: the carried balance (BR9, Q38)", () => {
    test("a key with a balance in the previous month and no cutover row posts that balance", async () => {
        const gor = await seedFg("GOR-30");
        const warehouse = await createWarehouse();
        await createFgStock(gor.id, warehouse, 30, await monthsBefore(1));

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const item = (await itemBySku("GOR-30"))!;
        const movements = await prisma.itemStockMovement.findMany({ where: { item_id: item.id } });
        expect(movements).toHaveLength(1);
        expect(movements[0]).toMatchObject({ movement_type: "IN", reason: "Migrasi saldo", warehouse_id: warehouse, stock_condition: "GOOD" });
        expect(Number(movements[0]!.qty)).toBe(30);
    });

    test("a newer row of 0 in the cutover month wins over an older balance: nothing is posted", async () => {
        const gor = await seedFg("GOR-30");
        const warehouse = await createWarehouse();
        await createFgStock(gor.id, warehouse, 30, await monthsBefore(1));
        await createFgStock(gor.id, warehouse, 0, await cutoverMonthDate());

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        expect(await prisma.itemStockMovement.count()).toBe(0);
        expect(await prisma.itemStockBalance.count()).toBe(0);
    });

    test("with rows in two older months, the latest month is used", async () => {
        const botol = await seedRm("BTL-30");
        const warehouse = await createWarehouse();
        await createRmStock(botol.id, warehouse, 11, await monthsBefore(2));
        await createRmStock(botol.id, warehouse, 22, await monthsBefore(1));

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const item = (await itemBySku("BTL-30"))!;
        const balances = await prisma.itemStockBalance.findMany({ where: { item_id: item.id } });
        expect(balances).toHaveLength(1);
        expect(Number(balances[0]!.qty)).toBe(22);
    });

    test("a carried paired RM balance adds to the FG row of the cutover month on one key", async () => {
        const { fg, rm } = await seedPair("A30-GOR");
        const warehouse = await createWarehouse();
        await createFgStock(fg.id, warehouse, 10, await cutoverMonthDate());
        await createRmStock(rm.id, warehouse, 40, await monthsBefore(1));

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const item = (await itemBySku("A30-GOR"))!;
        const movements = await prisma.itemStockMovement.findMany({ where: { item_id: item.id } });
        expect(movements).toHaveLength(1);
        expect(Number(movements[0]!.qty)).toBe(50);
    });

    test("the negative-balance blocker fires on a carried balance", async () => {
        const gor = await seedFg("GOR-30");
        const warehouse = await createWarehouse();
        await createFgStock(gor.id, warehouse, -5, await monthsBefore(1));

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(lines(result)).toContain(`Saldo negatif: GOR-30 ${warehouse} GOOD`);
        expect(await prisma.itemStockMovement.count()).toBe(0);
    });

    test("the fractional blocker fires on a carried balance", async () => {
        const { fg, rm } = await seedPair("A30-GOR");
        const warehouse = await createWarehouse();
        await createFgStock(fg.id, warehouse, 3, await monthsBefore(1));
        await createRmStock(rm.id, warehouse, 2.5, await monthsBefore(1));

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(result.blockers.map((blocker) => blocker.kind)).toEqual(["STOCK_QTY_FRACTIONAL"]);
    });

    test("the refused-condition blocker fires on a carried outlet balance", async () => {
        const outlet = await prisma.outlet.create({ data: { code: `IMIG-${crypto.randomUUID().slice(0, 8)}`, slug: `imig-${crypto.randomUUID()}`, name: "IMIG outlet" } });
        try {
            const gor = await seedFg("GOR-30");
            await createFgStock(gor.id, outlet.id, 2, await monthsBefore(1), "REJECT");

            const result = await runDryRun(prisma, { mapping: null });

            expect(result.blockers.map((blocker) => blocker.kind)).toEqual(["STOCK_CONDITION_REFUSED"]);
        } finally {
            await resetApplyWorld();
            await prisma.outlet.delete({ where: { id: outlet.id } });
        }
    });

    test("the dry run counts the carried keys as stock rows", async () => {
        const gor = await seedFg("GOR-30");
        const botol = await seedRm("BTL-30");
        const warehouse = await createWarehouse();
        await createFgStock(gor.id, warehouse, 30, await monthsBefore(1));
        await createRmStock(botol.id, warehouse, 5, await cutoverMonthDate());
        await createFgStock(gor.id, warehouse, 0, await cutoverMonthDate(), "REJECT");
        await createFgStock(gor.id, warehouse, 9, await monthsBefore(1), "REJECT");

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.report.counts!.stock_rows).toBe(2);
    });

    test("control totals: source equals target and include the carried key", async () => {
        const gor = await seedFg("GOR-30");
        const botol = await seedRm("BTL-30");
        const warehouse = await createWarehouse();
        await createFgStock(gor.id, warehouse, 30, await monthsBefore(1));
        await createFgStock(gor.id, warehouse, 8, await monthsBefore(2), "REJECT");
        await createFgStock(gor.id, warehouse, 0, await monthsBefore(1), "REJECT");
        await createRmStock(botol.id, warehouse, 6, await cutoverMonthDate());

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const totals = result.report.control_totals ?? [];
        expect(totals).toContainEqual({ name: "stock_rows", source: "2", target: "2" });
        expect(totals).toContainEqual({ name: `stock_qty:${warehouse}:GOOD`, source: "36.00", target: "36.00" });
        expect(totals.filter((total) => total.name.startsWith("stock_") && total.source !== total.target)).toEqual([]);
    });
});
