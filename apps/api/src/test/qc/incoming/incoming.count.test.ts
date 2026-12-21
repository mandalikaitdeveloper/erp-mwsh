import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { postQcLotStock } from "../../../modules/application/qc/internal/qc-item-stock.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { cleanupItemQcPos } from "../../purchase/po/po-item-qc.fixture.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { countBody, countedAs, countItem, NO_WEIGHT } from "./incoming.count-body.fixture.js";
import { seedPlanIncoming } from "./incoming.sampling-plan.fixture.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import {
    cleanupItemFlow, countLot, countRequestOf, lotOf, qcStockOf, seedReceivedFlow, stockOf, versionsOf, type ItemFlow,
} from "./incoming.item-flow.fixture.js";

// T6c: the count of a lot on the item ledger (BR2, BR9, BR15): a count delta posts HOLD ± at Gudang QC in the item unit, or GOOD ± at the
// destination of a lot that is already there. Main's count cases (QC-05, QC-06, QC-07, QC-22; Q06 step 5; BR7, BR22-BR25) on items.
// The services are called directly: the incoming service reads and routes load only after T6d (plan N1).
const cleanup = async () => {
    await cleanupItemFlow();
    await cleanupItemQcPos();
};
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

const slugOf = async (flow: ItemFlow) => (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: flow.incoming_id }, select: { slug: true } })).slug;
const poOf = (flow: ItemFlow) => prisma.purchaseOrder.findUniqueOrThrow({ where: { id: flow.po.po_id }, select: { status: true, version: true } });
const lotRow = async (flow: ItemFlow, batch = "B-1") => {
    const lot = await lotOf(flow, batch);
    return { hold: Number(lot.hold_qty), accepted: Number(lot.accepted_qty), received: Number(lot.received_qty), version: lot.version, counted_at: lot.counted_at, id: lot.id, slug: lot.slug };
};
const snapshot = async (flow: ItemFlow) => ({
    po: await poOf(flow),
    lot: await lotRow(flow),
    stock: await qcStockOf(flow),
    movements: await prisma.itemStockMovement.count({ where: { item_id: flow.po.item_ids[0]! } }),
    corrections: await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: flow.po.po_id } }),
    counts: await prisma.qCCount.count({ where: { incoming_id: flow.incoming_id } }),
    audits: await prisma.qCAuditEvent.count({ where: { incoming_id: flow.incoming_id } }),
});

describe("QC count on items (QC-05, QC-06, QC-07)", () => {
    test("a count equal to Jumlah diterima records the count without a movement or a coverage correction", async () => {
        // The receipt counts at once on a DIRECT incoming (the coverage of main's cases): a count then moves only the difference.
        const flow = await seedReceivedFlow({ batches: [100], coverage_rule: "DIRECT" });
        const before = await snapshot(flow);

        const { incoming } = await countLot(flow);

        const after = await snapshot(flow);
        expect(after.lot.counted_at).not.toBeNull();
        expect(after.lot.version).toBe(before.lot.version + 1);
        expect(after.counts).toBe(1);
        expect(after.movements).toBe(before.movements);
        expect(after.corrections).toBe(0);
        expect(after.po).toEqual(before.po);
        expect(incoming.status).toBe("QUALITY_CHECK");
        const count = await prisma.qCCount.findFirstOrThrow({ where: { lot_id: before.lot.id } });
        expect(count).toMatchObject({ matches_delivery_note: false, outcome: "RELEASED", posting_group_id: null });
        expect([count.expected_qty, count.previous_qty, count.actual_qty, count.delta_qty].map(Number)).toEqual([100, 100, 100, 0]);
    });

    test("BR2, BR15: count 98 of 100 posts HOLD −2 in the item unit (factor 2: −4), reopens 2 on the PO, and keeps the receipt quantity", async () => {
        const flow = await seedReceivedFlow({ batches: [100], ratio: 2, coverage_rule: "DIRECT" });
        expect((await poOf(flow)).status).toBe("RECEIVED");
        expect(await qcStockOf(flow)).toEqual({ hold: 200, good: 0, reject: 0 });

        const { incoming } = await countLot(flow, countedAs(98, "Kurang 2 saat hitung"));

        expect(await lotRow(flow)).toMatchObject({ received: 100, accepted: 98, hold: 98 });
        expect(await qcStockOf(flow)).toEqual({ hold: 196, good: 0, reject: 0 });
        expect((await poOf(flow)).status).toBe("PARTIALLY_RECEIVED");
        expect(incoming.po.version).toBe((await poOf(flow)).version);
        const correction = await prisma.purchaseReceiptQuantityCorrection.findFirstOrThrow({ where: { po_id: flow.po.po_id } });
        expect(Number(correction.delta_qty)).toBe(-2);
        const receiptItem = await prisma.purchaseReceiptItem.findUniqueOrThrow({ where: { id: correction.receipt_item_id } });
        expect([Number(receiptItem.qty), Number(receiptItem.missing_qty)]).toEqual([100, 0]);
        // The count has its own posting group, stored on the count row, and the item movement is HOLD −4 at Gudang QC.
        const count = await prisma.qCCount.findFirstOrThrow({ where: { incoming_id: flow.incoming_id } });
        const movement = await prisma.itemStockMovement.findFirstOrThrow({ where: { posting_group_id: count.posting_group_id! } });
        expect([movement.stock_condition, movement.warehouse_id, Number(movement.qty_after) - Number(movement.qty_before)]).toEqual(["HOLD", flow.po.qc_warehouse_id, -4]);
    });

    test("the unit conversion of a ROLL lot: 10 ROLL of 500 PCS, count 8, moves HOLD −1000 PCS", async () => {
        const flow = await seedReceivedFlow({ batches: [10], ratio: 500 });
        expect(await qcStockOf(flow)).toEqual({ hold: 5000, good: 0, reject: 0 });

        await countLot(flow, countedAs(8, "Kurang 2 roll"));

        expect(await qcStockOf(flow)).toEqual({ hold: 4000, good: 0, reject: 0 });
    });

    test("an actual quantity of zero is allowed and leaves the whole order open", async () => {
        const flow = await seedReceivedFlow({ batches: [100], coverage_rule: "DIRECT" });

        await countLot(flow, countedAs(0, "Barang salah kirim"));

        expect(await lotRow(flow)).toMatchObject({ accepted: 0, hold: 0 });
        expect(await qcStockOf(flow)).toEqual({ hold: 0, good: 0, reject: 0 });
        // Nothing is received any more: the PO derives ORDERED from the coverage (received 0), and the whole line is open.
        expect((await poOf(flow)).status).toBe("ORDERED");
    });

    test("a surplus above the PO remainder needs the reason field (BR23, BR24), and with it posts HOLD +10", async () => {
        const flow = await seedReceivedFlow({ batches: [100], coverage_rule: "DIRECT" });
        const before = await snapshot(flow);

        await expect(countLot(flow, countedAs(110))).rejects.toMatchObject({
            statusCode: 422, details: [expect.objectContaining({ path: ["count_items", 0, "over_receipt_reason"] })],
        });
        expect(await snapshot(flow)).toEqual(before);

        await countLot(flow, countedAs(110, "Lebih 10", "Bonus supplier"));

        expect(await qcStockOf(flow)).toEqual({ hold: 110, good: 0, reject: 0 });
        const correction = await prisma.purchaseReceiptQuantityCorrection.findFirstOrThrow({ where: { po_id: flow.po.po_id } });
        expect([Number(correction.delta_qty), correction.over_receipt_reason]).toEqual([10, "Bonus supplier"]);
    });

    test("an identical retry replays; key reuse and stale lot or Incoming versions are rejected (QC-22)", async () => {
        const flow = await seedReceivedFlow({ batches: [100] });
        const key = crypto.randomUUID();
        const request = await countRequestOf(flow, countedAs(98), { idempotency_key: key });
        const slug = await slugOf(flow);

        const first = await incomingService.recordCounts(slug, request, SYSTEM_ACTOR);
        const retry = await incomingService.recordCounts(slug, request, SYSTEM_ACTOR);

        expect([first.replayed, retry.replayed]).toEqual([false, true]);
        expect(await prisma.qCCount.count({ where: { incoming_id: flow.incoming_id } })).toBe(1);
        expect(await qcStockOf(flow)).toEqual({ hold: 98, good: 0, reject: 0 });
        const other = await countRequestOf(flow, countedAs(97), { idempotency_key: key });
        await expect(incomingService.recordCounts(slug, other, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
        await expect(incomingService.recordCounts(slug, { ...request, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "STALE_VERSION" });
        expect(await qcStockOf(flow)).toEqual({ hold: 98, good: 0, reject: 0 });
    });
});

describe("the idempotency key belongs to one actor (S11, T08)", () => {
    const OTHER_ACTOR = { ...SYSTEM_ACTOR, id: TEST_STAFF_ID, email: "staff.qc@test.local" };

    test("two actors use the same key for two counts; each one gets its own effect and its own replay", async () => {
        const [mine, other] = [await seedReceivedFlow({ batches: [100] }), await seedReceivedFlow({ batches: [100] })];
        const key = crypto.randomUUID();
        const [myCount, otherCount] = [await countRequestOf(mine, countedAs(98), { idempotency_key: key }), await countRequestOf(other, countedAs(97), { idempotency_key: key })];

        const first = await incomingService.recordCounts(await slugOf(mine), myCount, SYSTEM_ACTOR);
        const second = await incomingService.recordCounts(await slugOf(other), otherCount, OTHER_ACTOR);

        expect([first.replayed, second.replayed]).toEqual([false, false]);
        expect(await lotRow(other)).toMatchObject({ accepted: 97 });
        expect((await incomingService.recordCounts(await slugOf(mine), myCount, SYSTEM_ACTOR)).replayed).toBe(true);
        expect((await incomingService.recordCounts(await slugOf(other), otherCount, OTHER_ACTOR)).replayed).toBe(true);
        expect([await qcStockOf(mine), await qcStockOf(other)]).toEqual([{ hold: 98, good: 0, reject: 0 }, { hold: 97, good: 0, reject: 0 }]);
    });
});

describe("QC corrections COUNT and RECEIVE (Q06 step 5)", () => {
    const correctCount = async (flow: ItemFlow, over: { count_items?: unknown } = {}) => {
        const slug = await slugOf(flow);
        const count = await prisma.qCCount.findFirstOrThrow({ where: { incoming_id: flow.incoming_id, corrections: { none: {} } }, orderBy: { created_at: "desc" } });
        const { expected_version, expected_po_version } = await versionsOf(flow);
        return { slug, input: {
            expected_version, expected_po_version, idempotency_key: crypto.randomUUID(), correction_kind: "COUNT" as const,
            source_event_slug: count.slug, reason: "Salah hitung", ...over,
        } };
    };

    test("COUNT correction reverses the count once: HOLD +2 comes back in the item unit and the PO coverage is restored", async () => {
        const flow = await seedReceivedFlow({ batches: [100], ratio: 2, coverage_rule: "DIRECT" });
        await countLot(flow, countedAs(98, "Kurang 2"));
        expect(await qcStockOf(flow)).toEqual({ hold: 196, good: 0, reject: 0 });
        const { slug, input } = await correctCount(flow);

        await incomingService.correct(slug, input as Parameters<typeof incomingService.correct>[1], SYSTEM_ACTOR);

        expect(await qcStockOf(flow)).toEqual({ hold: 200, good: 0, reject: 0 });
        expect(await lotRow(flow)).toMatchObject({ accepted: 100, hold: 100, counted_at: null });
        expect((await poOf(flow)).status).toBe("RECEIVED");
        const correction = await prisma.qCIncomingCorrection.findFirstOrThrow({ where: { incoming_id: flow.incoming_id, kind: "COUNT" } });
        const movement = await prisma.itemStockMovement.findFirstOrThrow({ where: { posting_group_id: correction.posting_group_id! } });
        expect([movement.stock_condition, Number(movement.qty_after) - Number(movement.qty_before)]).toEqual(["HOLD", 4]);
        const current = await versionsOf(flow);
        await expect(incomingService.correct(slug, {
            ...input, idempotency_key: crypto.randomUUID(), expected_version: current.expected_version, expected_po_version: current.expected_po_version,
        } as Parameters<typeof incomingService.correct>[1], SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        expect(await qcStockOf(flow)).toEqual({ hold: 200, good: 0, reject: 0 });
    });

    test("RECEIVE correction reverses a lot that has no downstream transaction: HOLD −100 and the Incoming is cancelled", async () => {
        const flow = await seedReceivedFlow({ batches: [100] });
        const slug = await slugOf(flow);
        const lot = await lotOf(flow);
        const { expected_version, expected_po_version } = await versionsOf(flow);

        const { incoming } = await incomingService.correct(slug, {
            expected_version, expected_po_version, idempotency_key: crypto.randomUUID(), correction_kind: "RECEIVE", source_event_slug: lot.slug, reason: "Salah terima",
        }, SYSTEM_ACTOR);

        expect(incoming.status).toBe("CANCELLED");
        expect(await qcStockOf(flow)).toEqual({ hold: 0, good: 0, reject: 0 });
        const reversal = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { po_id: flow.po.po_id, type: "REVERSAL" } });
        expect(reversal.item_stock_movement_id).not.toBeNull();
    });

    test("RECEIVE correction is blocked while a count correction is active", async () => {
        const flow = await seedReceivedFlow({ batches: [100] });
        await countLot(flow, countedAs(98, "Kurang 2"));
        const lot = await lotOf(flow);
        const { expected_version, expected_po_version } = await versionsOf(flow);

        await expect(incomingService.correct(await slugOf(flow), {
            expected_version, expected_po_version, idempotency_key: crypto.randomUUID(), correction_kind: "RECEIVE", source_event_slug: lot.slug, reason: "Salah terima",
        }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_DOWNSTREAM_EXISTS" });

        expect(await qcStockOf(flow)).toEqual({ hold: 98, good: 0, reject: 0 });
    });

    test("T07 held lock: a COUNT correction that waits behind a lot holder sees the loan that committed first, and posts nothing", async () => {
        const flow = await seedReceivedFlow({ batches: [100] });
        await countLot(flow, countedAs(98, "Kurang 2"));
        const lot = await lotOf(flow);
        const { slug, input } = await correctCount(flow);
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM qc_lots WHERE id = ${lot.id}::uuid FOR UPDATE`;
            // The balance check of the lot keeps accepted = HOLD + loan (+ GOOD, REJECT, issued): 98 = 97 + 1.
            await tx.qCLot.update({ where: { id: lot.id }, data: { loan_outstanding_qty: 1, hold_qty: 97 } });
        });

        const correcting = incomingService.correct(slug, input as Parameters<typeof incomingService.correct>[1], SYSTEM_ACTOR)
            .then((value) => ({ ok: value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await held.release();

        expect(await correcting).toMatchObject({ error: { code: "QC_DOWNSTREAM_EXISTS" } });
        expect(await qcStockOf(flow)).toEqual({ hold: 98, good: 0, reject: 0 });
        expect(await prisma.qCIncomingCorrection.count({ where: { incoming_id: flow.incoming_id } })).toBe(0);
    });
});

describe("QC count refusals: no recount (BR7), downstream, the ledger", () => {
    test("AC14, AB1: a count on a counted lot gives 409 QC_LOT_ALREADY_COUNTED and changes no HOLD or coverage", async () => {
        const flow = await seedReceivedFlow({ batches: [100] });
        await countLot(flow, countedAs(99, "Kurang 1"));
        const before = await snapshot(flow);

        await expect(countLot(flow, countedAs(98))).rejects.toMatchObject({ statusCode: 409, code: "QC_LOT_ALREADY_COUNTED" });

        expect(await snapshot(flow)).toEqual(before);
    });

    test("AC14: a stale request on a counted lot still gets STALE_VERSION before the recount guard", async () => {
        const flow = await seedReceivedFlow({ batches: [100] });
        const stale = await countRequestOf(flow, countedAs(99, "Kurang 1"));
        await countLot(flow, countedAs(99, "Kurang 1"));

        await expect(incomingService.recordCounts(await slugOf(flow), stale, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
    });

    test("T-F3: an uncounted lot with a downstream record is refused with QC_DOWNSTREAM_EXISTS and nothing changes", async () => {
        const flow = await seedReceivedFlow({ batches: [100] });
        await prisma.qCLot.update({ where: { id: (await lotOf(flow)).id }, data: { issued_permanent_qty: 5, hold_qty: 95 } });
        const before = await snapshot(flow);

        await expect(countLot(flow)).rejects.toMatchObject({ statusCode: 400, code: "QC_DOWNSTREAM_EXISTS" });

        expect(await snapshot(flow)).toEqual(before);
    });

    test("QC-21 (c): the ledger refuses a count when the QC HOLD balance drifted, and nothing changes", async () => {
        const flow = await seedReceivedFlow({ batches: [100] });
        const lot = await lotOf(flow);
        // 60 of the HOLD left through another document, so the item balance is 40 while the lot still shows 100.
        await prisma.$transaction((tx) => postQcLotStock(tx, [{ lot_id: lot.id, warehouse_id: flow.po.qc_warehouse_id, stock_condition: "HOLD", delta: -60 }], { actor: "test", reason: "drift" }));
        const before = await snapshot(flow);

        await expect(countLot(flow, countedAs(10, "Kurang banyak"))).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await snapshot(flow)).toEqual(before);
    });

    test("AC5: a count of 10.5 for an FG line answers 422 QC_ITEM_UNIT_QTY_INVALID and keeps the HOLD", async () => {
        // The PO line, the Incoming item, and the lot are one FG item (BR9, BR15): the check reads the item type of the PO line.
        const seeded = await seedPlanIncoming([{ item_type: "FG", lots: [{ received: "100" }] }], { hold_balance: true });
        const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
        const lot = view.items![0]!.lots[0]!;
        const before = await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! }, select: { hold_qty: true, version: true, counted_at: true } });

        await expect(incomingService.recordCounts(seeded.slug, countBody(view, [countItem(lot, { ...countedAs(10.5), ...NO_WEIGHT })]), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "QC_ITEM_UNIT_QTY_INVALID" });

        expect(await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! }, select: { hold_qty: true, version: true, counted_at: true } })).toEqual(before);
        expect(await prisma.qCCount.count({ where: { lot_id: seeded.lot_ids[0]! } })).toBe(0);
    });

    test("the unit factor 1/3 makes an item-unit quantity with 3 decimals: a count of 10 answers 422 and posts nothing", async () => {
        const flow = await seedReceivedFlow({ batches: [100] });
        await prisma.purchaseOrderItem.update({ where: { id: flow.po.po_item_ids[0]! }, data: { item_unit_ratio_n: 1, item_unit_ratio_d: 3 } });
        const before = await snapshot(flow);

        await expect(countLot(flow, countedAs(10, "Kurang banyak"))).rejects.toMatchObject({ statusCode: 422, code: "QC_ITEM_UNIT_QTY_INVALID" });

        expect(await snapshot(flow)).toEqual(before);
    });
});

describe("AC34: the QC count of a lot at its destination moves GOOD there (BR17)", () => {
    test("counting 58 of 100 leaves GOOD 58 at the destination and nothing at Gudang QC", async () => {
        const flow = await seedReceivedFlow({ batches: [100], coverage_rule: "DIRECT" });
        const lot = await lotOf(flow);
        await prisma.$transaction((tx) => postQcLotStock(tx, [
            { lot_id: lot.id, warehouse_id: flow.po.qc_warehouse_id, stock_condition: "HOLD", delta: -100 },
            { lot_id: lot.id, warehouse_id: flow.po.warehouse_id, stock_condition: "GOOD", delta: 100 },
        ], { actor: "test", reason: "lot at destination" }));
        await prisma.qCLot.update({ where: { id: lot.id }, data: { stock_place: "DESTINATION", destination_warehouse_id: flow.po.warehouse_id } });

        await incomingService.recordCounts(await slugOf(flow), await countRequestOf(flow, countedAs(58, "Kurang 42")), SYSTEM_ACTOR);

        expect(await stockOf(flow, flow.po.warehouse_id, "GOOD")).toBe(58);
        expect(await qcStockOf(flow)).toEqual({ hold: 0, good: 0, reject: 0 });
        expect(await lotRow(flow)).toMatchObject({ accepted: 58, hold: 58 });
    });
});
