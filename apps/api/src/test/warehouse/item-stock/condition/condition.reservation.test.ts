import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { changeItemStockReservations, lockItemStockItems, lockItemStockWarehouse } from "../../../../lib/item-stock-ledger.js";
import { create, reverse } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import {
    GFG_SLUG,
    REJECT_ACTOR,
    balanceQty,
    cleanupRejects,
    documentsOf,
    newRejectFixture,
    rejectBody,
    reverseBody,
    sequenceNext,
    type RejectFixture,
} from "./condition.fixture.js";
import { postStock } from "../stock.fixture.js";

// Service tests of the reject against booked stock (README BR53, AC107; item-stock flow.md → S7c1: item ledger reservations,
// rule 4). A reject takes GOOD out, so it checks GOOD Tersedia and never consumes the reservation of a document. "Balik
// Dokumen" puts REJECT back to GOOD and has no reservation check. Each assertion reads the rows back from the tables (T07).

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fixture = await newRejectFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
});

// Books GOOD stock of the FG item at the fixture Warehouse for a transfer draft. Only the ledger writes reserved_qty (SOP 11).
async function reserveGood(qty: number): Promise<void> {
    await prisma.$transaction(async (tx) => {
        await lockItemStockWarehouse(tx, fixture.gfgId);
        await lockItemStockItems(tx, [fixture.fgId]);
        await changeItemStockReservations(tx, [{
            item_id: fixture.fgId, item_type: "FG", warehouse_id: fixture.gfgId, stock_condition: "GOOD", reserve_delta: qty,
        }]);
    }, { maxWait: 20_000, timeout: 30_000 });
}

const reservedGood = async (): Promise<number> => {
    const row = await prisma.itemStockBalance.findFirstOrThrow({
        where: { item_id: fixture.fgId, stock_condition: "GOOD", warehouse_id: fixture.gfgId },
    });
    return Number(row.reserved_qty);
};

describe("reject create against booked stock (AC107, BR53)", () => {
    test("AC107: GOOD 8 with Dipesan 8 (after an adjust OUT 2), a reject of 1 is refused and uses no number, document, or movement", async () => {
        await reserveGood(8);
        await postStock(fixture.gfgId, [{ itemId: fixture.fgId, itemType: "FG", delta: -2 }]);
        const before = await sequenceNext("IRJ", "202612");
        const movements = await prisma.itemStockMovement.count({ where: { item_id: fixture.fgId } });

        await expect(create(rejectBody(fixture, { qty: 1 }), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_INSUFFICIENT",
            details: [{ item_id: fixture.fgId, stock_condition: "GOOD", on_hand_qty: 8, reserved_qty: 8, available_qty: 0 }],
        });

        expect(await sequenceNext("IRJ", "202612")).toBe(before);
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
        expect(await prisma.itemStockMovement.count({ where: { item_id: fixture.fgId } })).toBe(movements);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(8);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
        expect(await reservedGood()).toBe(8);
    });

    test("AC107 with Dipesan 9 at GOOD 10 and Tersedia 1, a reject of 1 succeeds and a reject of 2 is refused", async () => {
        await reserveGood(9);

        await expect(create(rejectBody(fixture, { qty: 2 }), REJECT_ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        const result = await create(rejectBody(fixture, { qty: 1 }), REJECT_ACTOR);

        expect(result.replayed).toBe(false);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(9);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(1);
        expect(await reservedGood()).toBe(9);
    });

    test("a reject never consumes the reservation: Dipesan stays after a reject within Tersedia", async () => {
        await reserveGood(8);

        await create(rejectBody(fixture, { qty: 2 }), REJECT_ACTOR);

        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(8);
        expect(await reservedGood()).toBe(8);
    });

    test("Balik Dokumen of a reject is unchanged by a booking: REJECT goes back to GOOD", async () => {
        const created = await create(rejectBody(fixture, { qty: 4 }), REJECT_ACTOR);
        await reserveGood(6);

        await reverse(created.document.slug, reverseBody(), REJECT_ACTOR);

        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
        expect(await reservedGood()).toBe(6);
    });
});
