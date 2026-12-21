import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadSupplierCoverage } from "../../../lib/purchase-coverage/coverage.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { postQcLotStock } from "../../../modules/application/qc/internal/qc-item-stock.shared.js";
import { cleanupItemQcPos } from "../../purchase/po/po-item-qc.fixture.js";
import { countedAs, MATCHES_SJ, type CountRow } from "./incoming.count-body.fixture.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import {
    cleanupItemFlow, countItemOf, countLot, lotOf, qcStockOf, seedReceivedFlow, stockOf, versionsOf, type ItemFlow,
} from "./incoming.item-flow.fixture.js";
import { recordSplit, splitBody } from "./incoming.split-decision.fixture.js";

// Change 2 (BR12-BR14) on items (T6f): a COUNT correction carries one replacement count and runs as one transaction. Main's cases of
// `incoming.count-correction.test.ts` with the item ledger (BR2) in place of the RM ledger, and the lots made by the real receive service.
const cleanup = async () => {
    setSystemTime();
    await cleanupItemFlow();
    await cleanupItemQcPos();
};
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

const slugOf = async (flow: ItemFlow) => (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: flow.incoming_id }, select: { slug: true } })).slug;

/** One lot of `received` against a PO of 100 and a delivery note of `deliveryNote`. */
const receivedLot = (deliveryNote: number, received: number, over: { ordered?: number } = {}) =>
    seedReceivedFlow({ batches: [received], ordered: over.ordered ?? 100, delivery_note_qty: deliveryNote });

const openQtyOf = async (flow: ItemFlow): Promise<number | undefined> => (await loadSupplierCoverage(prisma, [flow.po.po_id]))[0]?.open_qty.toNumber();

type Replacement = { row: CountRow; replaceBatch?: string; expected_lot_version?: number };
/** A Koreksi Hitung of the last count of the first lot, with one replacement count. */
const correctionOf = async (flow: ItemFlow, replacement: Replacement | null, over: { idempotency_key?: string } = {}): Promise<incomingService.CorrectIncomingInput> => {
    const { expected_version, expected_po_version } = await versionsOf(flow);
    const first = await lotOf(flow);
    const count = await prisma.qCCount.findFirstOrThrow({ where: { lot_id: first.id, corrections: { none: {} } }, orderBy: { created_at: "desc" } });
    return {
        expected_version, expected_po_version, idempotency_key: over.idempotency_key ?? crypto.randomUUID(), correction_kind: "COUNT" as const,
        source_event_slug: count.slug, reason: "Salah hitung",
        ...(replacement && {
            count_items: [await countItemOf(flow, replacement.row, {
                ...(replacement.replaceBatch !== undefined && { batch: replacement.replaceBatch }),
                ...(replacement.expected_lot_version !== undefined && { expected_lot_version: replacement.expected_lot_version }),
            })],
        }),
    };
};

const lotRow = async (flow: ItemFlow, batch = "B-1") => {
    const lot = await lotOf(flow, batch);
    return { hold: Number(lot.hold_qty), accepted: Number(lot.accepted_qty), version: lot.version, counted_at: lot.counted_at };
};

const snapshot = async (flow: ItemFlow) => {
    const lot = await lotOf(flow);
    return {
        po: await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: flow.po.po_id }, select: { status: true, version: true } }),
        open: await openQtyOf(flow),
        lot: await lotRow(flow),
        stock: await qcStockOf(flow),
        movements: await prisma.itemStockMovement.count({ where: { item_id: flow.po.item_ids[0]! } }),
        coverageRows: await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: flow.po.po_id } }),
        counts: await prisma.qCCount.count({ where: { lot_id: lot.id } }),
        corrections: await prisma.qCIncomingCorrection.count({ where: { incoming_id: flow.incoming_id } }),
        audits: await prisma.qCAuditEvent.count({ where: { incoming_id: flow.incoming_id } }),
    };
};

const firstLotOf = (incoming: Awaited<ReturnType<typeof incomingService.correct>>["incoming"]) => incoming.items![0]!.lots[0]!;

describe("Koreksi Hitung with a replacement count (BR12)", () => {
    test("AC24: one request reverses the 27 and records 28; HOLD becomes 28 and the lot stays counted", async () => {
        const flow = await receivedLot(30, 30);
        await countLot(flow, countedAs(27, "Kurang 3"));
        const countedPo = (await versionsOf(flow)).incoming.po.version;

        const { incoming } = await incomingService.correct(await slugOf(flow), await correctionOf(flow, { row: countedAs(28, "Salah hitung") }), SYSTEM_ACTOR);

        const lot = firstLotOf(incoming);
        expect(lot).toMatchObject({ accepted_qty: 28, hold_qty: 28 });
        expect(lot.counted_at).not.toBeNull();
        expect(lot.counts).toHaveLength(2);
        expect(lot.counts[0]?.reversed).toBe(true);
        expect(lot.counts[1]).toMatchObject({ actual_qty: 28, previous_qty: 30, delta_qty: -2, reversed: false });
        expect(await stockOf(flow, flow.po.qc_warehouse_id, "HOLD")).toBe(28);
        expect(await openQtyOf(flow)).toBe(72);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: flow.po.po_id }, select: { version: true } });
        expect(po.version).toBeGreaterThan(countedPo);
        expect(incoming.po.version).toBe(po.version);
    });

    test("AC25: a replacement of 30 has delta 0 against Jumlah diterima 30, also when the SJ says 32 (lot-inspection BR6)", async () => {
        const flow = await receivedLot(32, 30);
        await countLot(flow, countedAs(27, "Kurang 5"));

        const { incoming } = await incomingService.correct(await slugOf(flow), await correctionOf(flow, { row: countedAs(30, "Diterima 30") }), SYSTEM_ACTOR);

        expect(firstLotOf(incoming).counts[1]).toMatchObject({ expected_qty: 30, previous_qty: 30, actual_qty: 30, delta_qty: 0, reversed: false });
        expect(firstLotOf(incoming)).toMatchObject({ accepted_qty: 30, hold_qty: 30 });
        expect(await stockOf(flow, flow.po.qc_warehouse_id, "HOLD")).toBe(30);
    });

    test("AC26, AB8: a refusal of the replacement (surplus without a reason) rolls back the reversal; HOLD and coverage stay", async () => {
        const flow = await receivedLot(90, 90);
        await countLot(flow, countedAs(88, "Kurang 2"));
        const before = await snapshot(flow);

        const failure = await incomingService.correct(await slugOf(flow), await correctionOf(flow, { row: countedAs(101, "Lebih") }), SYSTEM_ACTOR).catch((error: unknown) => error);

        expect(failure).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        expect(await snapshot(flow)).toEqual(before);
        expect(before.lot.hold).toBe(88);
        expect(before.stock.hold).toBe(88);
    });

    test("AC27, AB7: a replacement for another lot gives 422 and nothing changes", async () => {
        const flow = await seedReceivedFlow({ batches: [40, 60], ordered: 100 });
        await countLot(flow, countedAs(40), { batch: "B-1" });
        const before = await snapshot(flow);

        const failure = await incomingService.correct(await slugOf(flow), await correctionOf(flow, { row: countedAs(60), replaceBatch: "B-2" }), SYSTEM_ACTOR).catch((error: unknown) => error);

        expect(failure).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["count_items", 0, "lot_slug"] }] });
        expect(await snapshot(flow)).toEqual(before);
    });

    test("a stale replacement lot version gives 409 STALE_VERSION and nothing changes", async () => {
        const flow = await receivedLot(30, 30);
        await countLot(flow, countedAs(27, "Kurang 3"));
        const before = await snapshot(flow);
        const input = await correctionOf(flow, { row: countedAs(28, "Salah hitung"), expected_lot_version: before.lot.version - 1 });

        await expect(incomingService.correct(await slugOf(flow), input, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect(await snapshot(flow)).toEqual(before);
    });

    test("AC28: a lot with a decision keeps the downstream refusal and nothing changes", async () => {
        const flow = await receivedLot(30, 30);
        const { incoming: counted } = await countLot(flow, countedAs(27, "Kurang 3"));
        await recordSplit(await slugOf(flow), splitBody(counted, firstLotOf(counted), { good: 27, reject: 0 }), SYSTEM_ACTOR);
        const before = await snapshot(flow);
        const input = await correctionOf(flow, { row: countedAs(28, "Salah hitung") });

        await expect(incomingService.correct(await slugOf(flow), input, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "QC_DOWNSTREAM_EXISTS" });
        expect(await snapshot(flow)).toEqual(before);
    });

    test("AB9: an identical replay returns the stored result; the same key with another replacement gets 409", async () => {
        const flow = await receivedLot(30, 30);
        await countLot(flow, countedAs(27, "Kurang 3"));
        const slug = await slugOf(flow);
        const input = await correctionOf(flow, { row: countedAs(28, "Salah hitung") });

        const first = await incomingService.correct(slug, input, SYSTEM_ACTOR);
        const retry = await incomingService.correct(slug, input, SYSTEM_ACTOR);

        expect(first.replayed).toBe(false);
        expect(retry.replayed).toBe(true);
        expect(await prisma.qCCount.count({ where: { lot_id: (await lotOf(flow)).id } })).toBe(2);
        await expect(incomingService.correct(slug, { ...input, count_items: [{ ...input.count_items![0]!, over_receipt_reason: "Alasan lain" }] }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        await expect(incomingService.correct(slug, { ...input, count_items: undefined }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("a correction without a replacement still reverses only (existing behavior)", async () => {
        const flow = await receivedLot(30, 30);
        await countLot(flow, countedAs(27, "Kurang 3"));

        const { incoming } = await incomingService.correct(await slugOf(flow), await correctionOf(flow, null), SYSTEM_ACTOR);

        expect(firstLotOf(incoming)).toMatchObject({ accepted_qty: 30, hold_qty: 30, counted_at: null });
        expect(firstLotOf(incoming).counts).toHaveLength(1);
        expect(await stockOf(flow, flow.po.qc_warehouse_id, "HOLD")).toBe(30);
    });
});

describe("Surplus reason at the field (lot-inspection BR24)", () => {
    // AC30 on a COUNT incoming (the receipt flow of production): incoming.count-correction.coverage.test.ts.
    test("the replacement of a Koreksi Hitung gives the same 422 detail path", async () => {
        const flow = await receivedLot(90, 90);
        await countLot(flow, MATCHES_SJ);

        await expect(incomingService.correct(await slugOf(flow), await correctionOf(flow, { row: countedAs(101, "Lebih") }), SYSTEM_ACTOR))
            .rejects.toMatchObject({
                statusCode: 422,
                code: "VALIDATION_ERROR",
                details: [{ path: ["count_items", 0, "over_receipt_reason"], message: "Alasan jumlah melebihi sisa PO wajib diisi" }],
            });
    });
});

describe("BR17: a COUNT correction of a DIRECT lot moves the destination GOOD back (D12–D14)", () => {
    test("BR17: a COUNT correction reverses the count move, GOOD returns to 60 and PO Open to 40", async () => {
        const flow = await seedReceivedFlow({ batches: [60], ordered: 100, coverage_rule: "DIRECT" });
        const lot = await lotOf(flow);
        await prisma.$transaction((tx) => postQcLotStock(tx, [
            { lot_id: lot.id, warehouse_id: flow.po.qc_warehouse_id, stock_condition: "HOLD", delta: -60 },
            { lot_id: lot.id, warehouse_id: flow.po.warehouse_id, stock_condition: "GOOD", delta: 60 },
        ], { actor: "test", reason: "lot at destination" }));
        await prisma.qCLot.update({ where: { id: lot.id }, data: { stock_place: "DESTINATION", destination_warehouse_id: flow.po.warehouse_id } });
        await countLot(flow, countedAs(58, "Selisih timbang"));
        expect(await stockOf(flow, flow.po.warehouse_id, "GOOD")).toBe(58);
        expect(await openQtyOf(flow)).toBe(42);

        await incomingService.correct(await slugOf(flow), await correctionOf(flow, null), SYSTEM_ACTOR);

        expect(await stockOf(flow, flow.po.warehouse_id, "GOOD")).toBe(60);
        expect(await openQtyOf(flow)).toBe(40);
    });
});
