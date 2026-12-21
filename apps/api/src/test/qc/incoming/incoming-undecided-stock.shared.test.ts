import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma, type StockCondition } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { postUndecidedStock, undecidedStockPlace } from "../../../modules/application/qc/incoming/internal/incoming-undecided-stock.shared.js";
import { postQcLotStock } from "../../../modules/application/qc/internal/qc-item-stock.shared.js";
import { lockItemLots } from "../../../modules/application/qc/internal/qc.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { cleanupRealQcLots, seedRealQcLot, type RealQcLot } from "../internal/qc-lot.fixture.js";

// T6c: the movement of the undecided quantity of a lot at its place (lot-release BR1, BR5; design BR2, BR13): HOLD at Gudang QC, or GOOD at
// the destination of a lot that is already there. The count, the count correction, and the receive correction use it. It posts through
// the item ledger adapter in the item unit, under the lot lock. This file loads without the incoming service, so it runs before T6d to T7b.
const TX = { maxWait: 20_000, timeout: 30_000 };
const LEDGER = { actor: "undecided-stock-test@test.local", reason: "undecided stock test" };

beforeEach(cleanupRealQcLots);
afterEach(cleanupRealQcLots);
afterAll(cleanupRealQcLots);

const balance = async (lot: RealQcLot, warehouseId: string, condition: StockCondition): Promise<string> =>
    (await prisma.itemStockBalance.findFirst({ where: { item_id: lot.item_id, warehouse_id: warehouseId, stock_condition: condition } }))?.qty.toFixed() ?? "0";

/** Funds a key of the lot through the adapter (line unit), as the receipt does for HOLD. */
const fund = (lot: RealQcLot, warehouseId: string, condition: StockCondition, qty: number) =>
    prisma.$transaction((tx) => postQcLotStock(tx, [{ lot_id: lot.lot_id, warehouse_id: warehouseId, stock_condition: condition, delta: qty }], LEDGER), TX);

/** One command under the lot lock, as a service does: lock the lot, then post. */
const underLotLock = <T>(lot: RealQcLot, run: (tx: Prisma.TransactionClient, locked: Awaited<ReturnType<typeof lockItemLots>>[number]) => Promise<T>): Promise<T> =>
    prisma.$transaction(async (tx) => {
        const [locked] = await lockItemLots(tx, [lot.lot_id]);
        return run(tx, locked!);
    }, TX);

const post = (lot: RealQcLot, delta: number) =>
    underLotLock(lot, (tx, locked) => postUndecidedStock(tx, locked, new Prisma.Decimal(delta), { posting_group_id: crypto.randomUUID(), ...LEDGER }));

describe("undecidedStockPlace", () => {
    test("a lot in Gudang QC is HOLD at its QC Warehouse", async () => {
        const lot = await seedRealQcLot({ qty: 10 });

        const place = await underLotLock(lot, (tx, locked) => undecidedStockPlace(tx, locked));

        expect(place).toEqual({ warehouse_id: lot.qc_warehouse_id, condition: "HOLD", direct: false });
    });

    test("a lot at its destination is GOOD at that Warehouse (BR13: no FG pair is read)", async () => {
        const lot = await seedRealQcLot({ qty: 10 });
        await prisma.qCLot.update({ where: { id: lot.lot_id }, data: { stock_place: "DESTINATION", destination_warehouse_id: lot.destination_warehouse_id } });

        const place = await underLotLock(lot, (tx, locked) => undecidedStockPlace(tx, locked));

        expect(place).toEqual({ warehouse_id: lot.destination_warehouse_id, condition: "GOOD", direct: true });
    });

    test("a lot at its destination without a destination Warehouse is a broken row: a plain Error, not a client error (E04)", async () => {
        const lot = await seedRealQcLot({ qty: 10 });
        await prisma.qCLot.update({ where: { id: lot.lot_id }, data: { stock_place: "DESTINATION", destination_warehouse_id: null } });

        const refused = await underLotLock(lot, (tx, locked) => undecidedStockPlace(tx, locked)).then(() => null, (error: unknown) => error);

        expect(refused).toBeInstanceOf(Error);
        expect((refused as Error).message).toContain("has no destination warehouse");
        expect(refused).not.toHaveProperty("statusCode");
    });

    test("a QC Warehouse that lost the QC_INCOMING role refuses with 400 WAREHOUSE_STOCK_ROLE_INVALID", async () => {
        const lot = await seedRealQcLot({ qty: 10 });
        await prisma.warehouse.update({ where: { id: lot.qc_warehouse_id }, data: { stock_role: "STANDARD" } });
        try {
            await expect(underLotLock(lot, (tx, locked) => undecidedStockPlace(tx, locked))).rejects.toMatchObject({ statusCode: 400, code: "WAREHOUSE_STOCK_ROLE_INVALID" });
        } finally {
            await prisma.warehouse.update({ where: { id: lot.qc_warehouse_id }, data: { stock_role: "QC_INCOMING" } });
        }
    });
});

describe("postUndecidedStock", () => {
    test("moves HOLD at Gudang QC in the item unit: −40 ROLL of factor 2 takes 80 off the HOLD, and the movement id is returned", async () => {
        const lot = await seedRealQcLot({ qty: 100, ratio: 2 });
        await fund(lot, lot.qc_warehouse_id, "HOLD", 100);
        expect(await balance(lot, lot.qc_warehouse_id, "HOLD")).toBe("200");

        const posting = await post(lot, -40);

        expect(await balance(lot, lot.qc_warehouse_id, "HOLD")).toBe("120");
        const movement = await prisma.itemStockMovement.findFirstOrThrow({ where: { item_id: lot.item_id }, orderBy: { id: "desc" } });
        expect(posting.movement_id).toBe(movement.id);
        expect([movement.stock_condition, Number(movement.qty_after) - Number(movement.qty_before)]).toEqual(["HOLD", -80]);
    });

    test("moves GOOD at the destination for a lot that is there, and nothing at Gudang QC", async () => {
        const lot = await seedRealQcLot({ qty: 100 });
        await fund(lot, lot.destination_warehouse_id, "GOOD", 100);
        await prisma.qCLot.update({ where: { id: lot.lot_id }, data: { stock_place: "DESTINATION", destination_warehouse_id: lot.destination_warehouse_id } });

        await post(lot, -42);

        expect(await balance(lot, lot.destination_warehouse_id, "GOOD")).toBe("58");
        expect(await balance(lot, lot.qc_warehouse_id, "HOLD")).toBe("0");
    });

    test("a zero delta posts nothing and has no movement", async () => {
        const lot = await seedRealQcLot({ qty: 10 });

        const posting = await post(lot, 0);

        expect(posting.movement_id).toBeNull();
        expect(await prisma.itemStockMovement.count({ where: { item_id: lot.item_id } })).toBe(0);
    });

    test("a shortage refuses with 400 STOCK_INSUFFICIENT and the stock opname message, and nothing posts (BR19)", async () => {
        const lot = await seedRealQcLot({ qty: 100 });
        await fund(lot, lot.qc_warehouse_id, "HOLD", 30);

        await expect(post(lot, -31)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT", message: "Stok gudang tujuan tidak mencukupi. Jalankan stok opname dulu." });

        expect(await balance(lot, lot.qc_warehouse_id, "HOLD")).toBe("30");
        expect(await prisma.itemStockMovement.count({ where: { item_id: lot.item_id } })).toBe(1);
    });

    test("T07 held lock: two corrections that wait for the same lot post one after the other; the second sees the balance of the first", async () => {
        const lot = await seedRealQcLot({ qty: 100 });
        await fund(lot, lot.qc_warehouse_id, "HOLD", 100);
        const held = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_lots WHERE id = ${lot.lot_id}::uuid FOR UPDATE`; });
        const settle = (call: Promise<unknown>) => call.then((value) => ({ ok: value }), (error: unknown) => ({ error }));

        const first = settle(post(lot, -60));
        await waitForLockWaiters(1);
        const second = settle(post(lot, -60));
        await waitForLockWaiters(2);
        await held.release();
        const results = await Promise.all([first, second]);

        expect(results.filter((result) => "ok" in result)).toHaveLength(1);
        expect(results.find((result) => "error" in result)).toMatchObject({ error: { code: "STOCK_INSUFFICIENT" } });
        expect(await balance(lot, lot.qc_warehouse_id, "HOLD")).toBe("40");
        expect(await prisma.itemStockMovement.count({ where: { item_id: lot.item_id } })).toBe(2);
    });
});
