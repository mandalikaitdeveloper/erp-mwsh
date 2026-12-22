import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma, type StockCondition } from "@prisma/client";
import { Hono } from "hono";
import prisma from "../../../config/prisma.js";
import { AppError } from "../../../lib/errors.js";
import { errorHandler } from "../../../middleware/error.handler.js";
import { directEntry, directTargets } from "../../../modules/application/qc/internal/direct-stock.shared.js";
import { postQcLotStock } from "../../../modules/application/qc/internal/qc-item-stock.shared.js";
import { applyRelease, planRelease } from "../../../modules/application/qc/internal/release-step.shared.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupRealQcLots, seedRealQcLot, type RealQcLot } from "./qc-lot.fixture.js";

// T6e, AC12 (BR2, BR13): the release step of #995 on the item ledger. A DIRECT lot (stock_place DESTINATION) goes back to Gudang QC:
// destination GOOD falls, Gudang QC HOLD rises, in the item unit of the lot. The item of the lot names the stock key (no FG pair).
// A destination under stock opname refuses with 409 STOCK_WAREHOUSE_FROZEN and nothing moves. The lots are real rows (`seedRealQcLot`).
const TX = { maxWait: 20_000, timeout: 30_000 };
const OPNAME_HASH = "d".repeat(64);
const SETUP = { actor: "release-step-test@test.local", reason: "release step test setup" };

const cleanup = async () => {
    await prisma.stockOpname.deleteMany({ where: { create_request_hash: OPNAME_HASH } });
    await prisma.qCAuditEvent.deleteMany({ where: { incoming: { po: { supplier: { code: { startsWith: "PIQC-S-" } } } } } });
    await cleanupRealQcLots();
};
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

const balanceOf = async (lot: RealQcLot, warehouseId: string, condition: StockCondition): Promise<number> =>
    Number((await prisma.itemStockBalance.findFirst({ where: { item_id: lot.item_id, warehouse_id: warehouseId, stock_condition: condition } }))?.qty ?? 0);
const goodAtDestination = (lot: RealQcLot) => balanceOf(lot, lot.destination_warehouse_id, "GOOD");
const holdAtQc = (lot: RealQcLot) => balanceOf(lot, lot.qc_warehouse_id, "HOLD");
const events = () => prisma.qCAuditEvent.findMany({ where: { event_type: "LOT_PLACE_DECIDED" } });
const brief = (rows: Awaited<ReturnType<typeof planRelease>>) => rows.map(({ qty, result, reason }) => ({ qty, result, reason }));

/**
 * A lot as a receive before lot-release left it (BR5): the goods are GOOD at the destination, the lot is in `DESTINATION`, and Gudang QC
 * holds nothing. The GOOD is posted through the adapter, as the real receive does (qty in the line unit).
 */
const seedDirectLot = async (input: { qty: number; ratio?: number }): Promise<RealQcLot> => {
    const lot = await seedRealQcLot(input);
    await prisma.$transaction((tx) => postQcLotStock(tx, [{ lot_id: lot.lot_id, warehouse_id: lot.destination_warehouse_id, stock_condition: "GOOD", delta: input.qty }], SETUP), TX);
    await prisma.qCLot.update({ where: { id: lot.lot_id }, data: { stock_place: "DESTINATION" } });
    return lot;
};

const freeze = (warehouseId: string) => prisma.stockOpname.create({ data: {
    slug: `so-${crypto.randomUUID().slice(0, 8)}`, document_number: `SO-9998-${crypto.randomUUID().slice(0, 8)}`, warehouse_id: warehouseId, stock_domain: "LEGACY", status: "COUNTING",
    scheduled_on: new Date("2026-12-01T00:00:00.000Z"), stock_period: new Date("2026-12-01T00:00:00.000Z"), count_month: new Date("2026-12-01T00:00:00.000Z"), tolerance_pct: 0,
    pic_account_id: TEST_SUPERADMIN_ID, created_by_id: TEST_SUPERADMIN_ID, create_idempotency_key: crypto.randomUUID(), create_request_hash: OPNAME_HASH,
} });

describe("AC12: the release step moves a DIRECT lot back to Gudang QC in the item ledger (BR2)", () => {
    test("AC12: a lot of 10 at an RM destination: destination GOOD falls 10, Gudang QC HOLD rises 10, one group of two movements of the lot item; a second run moves nothing", async () => {
        const lot = await seedDirectLot({ qty: 10 });
        expect([await goodAtDestination(lot), await holdAtQc(lot)]).toEqual([10, 0]);

        const plan = await planRelease(prisma);
        expect(brief(plan)).toEqual([{ qty: 10, result: "MOVED", reason: null }]);
        const done = await applyRelease(prisma, plan);

        expect(brief(done)).toEqual(brief(plan));
        expect([await goodAtDestination(lot), await holdAtQc(lot)]).toEqual([0, 10]);
        expect(await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id }, select: { stock_place: true, version: true, hold_qty: true } }))
            .toMatchObject({ stock_place: "QC_WAREHOUSE", version: 2, hold_qty: expect.anything() });
        const [event] = await events();
        expect(event).toMatchObject({ lot_id: lot.lot_id, payload: { result: "MOVED", reason: null, qty: "10.00" } });
        // BR13: the movements carry the item of the lot itself, in one posting group. Nothing carries another item.
        const movements = await prisma.itemStockMovement.findMany({ where: { posting_group_id: event!.posting_group_id! }, orderBy: { id: "asc" } });
        expect(movements.map((row) => [row.item_id, row.warehouse_id, row.stock_condition, Number(row.qty_after) - Number(row.qty_before)]))
            .toEqual([[lot.item_id, lot.destination_warehouse_id, "GOOD", -10], [lot.item_id, lot.qc_warehouse_id, "HOLD", 10]]);

        expect(brief(await applyRelease(prisma, await planRelease(prisma)))).toEqual([]);
        expect([await goodAtDestination(lot), await holdAtQc(lot)]).toEqual([0, 10]);
    });

    test("the quantity moves in the item unit: a lot of 2 with the frozen factor 12 takes 24 from GOOD and gives 24 to HOLD", async () => {
        const lot = await seedDirectLot({ qty: 2, ratio: 12 });
        expect(await goodAtDestination(lot)).toBe(24);

        expect(brief(await applyRelease(prisma, await planRelease(prisma)))).toEqual([{ qty: 2, result: "MOVED", reason: null }]);

        expect([await goodAtDestination(lot), await holdAtQc(lot)]).toEqual([0, 24]);
    });

    test("a lot counted as 0 moves only its place", async () => {
        const lot = await seedDirectLot({ qty: 5 });
        await prisma.qCLot.update({ where: { id: lot.lot_id }, data: { accepted_qty: 0, hold_qty: 0 } });

        expect(brief(await applyRelease(prisma, await planRelease(prisma)))).toEqual([{ qty: 0, result: "MOVED", reason: null }]);

        expect(await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id }, select: { stock_place: true } })).toEqual({ stock_place: "QC_WAREHOUSE" });
        expect([await goodAtDestination(lot), await holdAtQc(lot)]).toEqual([5, 0]);
        expect((await events())[0]!.posting_group_id).toBeNull();
    });
});

describe("AC12: a destination under stock opname refuses with 409 STOCK_WAREHOUSE_FROZEN and nothing moves", () => {
    test("the step waits: no event, no movement, the lot stays in DESTINATION; after the opname it moves", async () => {
        const lot = await seedDirectLot({ qty: 10 });
        await freeze(lot.destination_warehouse_id);
        const movementsBefore = await prisma.itemStockMovement.count({ where: { item_id: lot.item_id } });

        const plan = await planRelease(prisma);
        expect(brief(plan)).toEqual([{ qty: 10, result: "WAITING", reason: expect.stringContaining("sedang stock opname") }]);
        expect(brief(await applyRelease(prisma, plan))).toEqual(brief(plan));

        expect([await goodAtDestination(lot), await holdAtQc(lot)]).toEqual([10, 0]);
        expect(await prisma.itemStockMovement.count({ where: { item_id: lot.item_id } })).toBe(movementsBefore);
        expect((await events()).length).toBe(0);
        expect(await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id }, select: { stock_place: true, version: true } })).toEqual({ stock_place: "DESTINATION", version: 1 });

        await prisma.stockOpname.deleteMany({ where: { create_request_hash: OPNAME_HASH } });
        expect(brief(await applyRelease(prisma, await planRelease(prisma)))).toEqual([{ qty: 10, result: "MOVED", reason: null }]);
    });

    test("the ledger itself answers 409 STOCK_WAREHOUSE_FROZEN for the release postings of a frozen destination, and no balance changes", async () => {
        const lot = await seedDirectLot({ qty: 10 });
        await freeze(lot.destination_warehouse_id);

        const posting = prisma.$transaction((tx) => postQcLotStock(tx, [
            directEntry(lot.lot_id, { warehouse_id: lot.destination_warehouse_id }, "GOOD", directQty(-10)),
            directEntry(lot.lot_id, { warehouse_id: lot.qc_warehouse_id }, "HOLD", directQty(10)),
        ], SETUP), TX);

        await expect(posting).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
        expect([await goodAtDestination(lot), await holdAtQc(lot)]).toEqual([10, 0]);
    });

    test("a Gudang QC under stock opname waits too", async () => {
        const lot = await seedDirectLot({ qty: 10 });
        await freeze(lot.qc_warehouse_id);

        const done = await applyRelease(prisma, await planRelease(prisma));

        expect(brief(done)).toEqual([{ qty: 10, result: "WAITING", reason: expect.stringContaining("sedang stock opname") }]);
        expect([await goodAtDestination(lot), await holdAtQc(lot)]).toEqual([10, 0]);
    });
});

describe("the other refusals of the step", () => {
    test("a destination with less GOOD than the lot keeps the lot: KEPT with an event, nothing moves", async () => {
        const lot = await seedDirectLot({ qty: 10 });
        // Other stock leaves the destination (production use), so only 4 of the 10 are left.
        await prisma.$transaction((tx) => postQcLotStock(tx, [directEntry(lot.lot_id, { warehouse_id: lot.destination_warehouse_id }, "GOOD", directQty(-6))], SETUP), TX);

        const plan = await planRelease(prisma);
        expect(brief(plan)).toEqual([{ qty: 10, result: "KEPT", reason: "Stok gudang tujuan kurang dari jumlah lot" }]);
        expect(brief(await applyRelease(prisma, plan))).toEqual(brief(plan));

        expect([await goodAtDestination(lot), await holdAtQc(lot)]).toEqual([4, 0]);
        expect(await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id }, select: { stock_place: true } })).toEqual({ stock_place: "DESTINATION" });
        expect((await events())[0]).toMatchObject({ payload: { result: "KEPT", reason: "Stok gudang tujuan kurang dari jumlah lot" } });
    });

    test("its Gudang QC has another role now: the plan and the run say so, no event", async () => {
        const lot = await seedDirectLot({ qty: 10 });
        const qcRole = (await prisma.warehouse.findUniqueOrThrow({ where: { id: lot.qc_warehouse_id }, select: { stock_role: true } })).stock_role;
        await prisma.warehouse.update({ where: { id: lot.qc_warehouse_id }, data: { stock_role: "STANDARD" } });
        try {
            const plan = await planRelease(prisma);
            expect(brief(plan)).toEqual([{ qty: 10, result: "WAITING", reason: "Gudang QC lot bukan lagi gudang QC" }]);
            expect(brief(await applyRelease(prisma, plan))).toEqual(brief(plan));
            expect((await events()).length).toBe(0);
        } finally {
            await prisma.warehouse.update({ where: { id: lot.qc_warehouse_id }, data: { stock_role: qcRole } });
        }
    });

    test("a lot in Gudang QC (no DIRECT place) is not a candidate", async () => {
        await seedRealQcLot({ qty: 10 });

        expect(await planRelease(prisma)).toEqual([]);
    });
});

describe("directTargets and directEntry (BR13, E04)", () => {
    test("the target of a lot is its destination Warehouse, and an entry names the lot, the Warehouse, and the condition", () => {
        const targets = directTargets([{ id: "lot-1", destination_warehouse_id: "wh-1" }]);

        expect(targets.get("lot-1")).toEqual({ warehouse_id: "wh-1" });
        expect(directEntry("lot-1", targets.get("lot-1")!, "GOOD", directQty(-3))).toMatchObject({ lot_id: "lot-1", warehouse_id: "wh-1", stock_condition: "GOOD" });
    });

    test("a lot without a destination is a plain Error (the generic 500), not an AppError", () => {
        let thrown: unknown;
        try {
            directTargets([{ id: "lot-2", destination_warehouse_id: null }]);
        } catch (error) {
            thrown = error;
        }

        expect(thrown).toBeInstanceOf(Error);
        expect(thrown).not.toBeInstanceOf(AppError);
        expect((thrown as Error).message).toContain("lot-2");
    });

    test("BE-B-01: a route that reads such a lot answers 500 INTERNAL_SERVER_ERROR with the generic message and no internal text", async () => {
        const app = new Hono();
        app.onError(errorHandler);
        app.get("/lot-destination", () => {
            directTargets([{ id: "lot-3", destination_warehouse_id: null }]);
            return new Response("unreachable");
        });

        const response = await app.request("/lot-destination");
        const text = await response.text();

        expect(response.status).toBe(500);
        expect(JSON.parse(text)).toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: "Internal Server Error" });
        expect(text).not.toContain("lot-3");
    });
});

function directQty(value: number): Prisma.Decimal {
    return new Prisma.Decimal(value);
}
