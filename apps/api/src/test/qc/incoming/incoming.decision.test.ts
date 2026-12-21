import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { postQcLotStock } from "../../../modules/application/qc/internal/qc-item-stock.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { cleanupItemQcPos } from "../../purchase/po/po-item-qc.fixture.js";
import { recordSplit, splitBody, type SplitRow } from "./incoming.split-decision.fixture.js";
import {
    cleanupItemFlow, countLot, lotOf, qcStockOf, seedReceivedFlow, stockOf, versionsOf, type ItemFlow,
} from "./incoming.item-flow.fixture.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";

// T6c: the quality decision of a lot on the item ledger (BR2, BR9, BR13): HOLD − (good + reject) and GOOD +, REJECT + at Gudang QC in the
// item unit, one posting group per decision row. A DIRECT lot at its destination moves only the rejected part, GOOD → REJECT there.
// Main's decision cases (QC-08, QC-09, QC-20, QC-22; Q08 step 4) on items. The service is called directly (plan N1).
const cleanup = async () => {
    await cleanupItemFlow();
    await cleanupItemQcPos();
};
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

/** Receives the given batches of line 0 and counts the listed lots without a difference (one request per lot). */
const countedFlow = async (batches: number[], countBatches = batches.map((_qty, index) => index), ratio?: number): Promise<ItemFlow> => {
    const flow = await seedReceivedFlow({ batches, ...(ratio !== undefined && { ratio }) });
    for (const index of countBatches) await countLot(flow, {}, { batch: `B-${index + 1}` });
    return flow;
};

const slugOf = async (flow: ItemFlow) => (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: flow.incoming_id }, select: { slug: true } })).slug;

/** One free-split decision on the current versions (the lots from before final-decision have these rows). */
const decide = async (flow: ItemFlow, { batch = "B-1", ...row }: SplitRow & { batch?: string }, key: string = crypto.randomUUID()) => {
    const lot = await lotOf(flow, batch);
    const { incoming } = await versionsOf(flow);
    return recordSplit(await slugOf(flow), { ...splitBody(incoming, lot, row), idempotency_key: key }, SYSTEM_ACTOR);
};

/** The decision row version that a stale request carries: the one before the decision. */
const lotState = async (flow: ItemFlow, batch = "B-1") => {
    const lot = await lotOf(flow, batch);
    return { good: Number(lot.good_qty), reject: Number(lot.reject_qty), hold: Number(lot.hold_qty), version: lot.version, counted_at: lot.counted_at };
};

const holdLotLock = (lotId: string, change?: Record<string, number>) => holdLock(async (tx) => {
    await tx.$queryRaw`SELECT id FROM qc_lots WHERE id = ${lotId}::uuid FOR UPDATE`;
    if (change) await tx.qCLot.update({ where: { id: lotId }, data: change });
});

describe("QC decisions per lot (QC-08, QC-09, QC-20, QC-25)", () => {
    test("received 100, consumption 5, GOOD 80, REJECT 10 leaves HOLD 5: HOLD −90, GOOD +80, REJECT +10 at Gudang QC in one posting group", async () => {
        const flow = await countedFlow([100]);
        const lot = await lotOf(flow);
        // Consumption 5 of the sample, written directly: the Goods Issue service is Q07 (T7). The HOLD leaves through the adapter.
        await prisma.$transaction((tx) => postQcLotStock(tx, [{ lot_id: lot.id, warehouse_id: flow.po.qc_warehouse_id, stock_condition: "HOLD", delta: -5 }], { actor: "test", reason: "sample" }));
        await prisma.qCLot.update({ where: { id: lot.id }, data: { hold_qty: 95, issued_permanent_qty: 5 } });
        // The count of a COUNT lot owns one coverage row (its receipt); the decision adds none.
        const coverageRows = await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: flow.po.po_id } });

        const { incoming } = await decide(flow, { good: 80, reject: 10, reason: "Kemasan rusak" });

        expect(await lotState(flow)).toMatchObject({ good: 80, reject: 10, hold: 5 });
        expect(await qcStockOf(flow)).toEqual({ hold: 5, good: 80, reject: 10 });
        // The reason of a REJECT is on its baris cacat (lot-inspection BR38).
        expect(await prisma.qCDecisionDefect.findMany({ where: { decision: { lot_id: lot.id } }, select: { source: true, reason: true } }))
            .toEqual([{ source: "SAMPLE", reason: "Kemasan rusak" }]);
        // The rest of the lot stays HOLD; the sample did not release it (QC-08).
        expect(incoming.status).toBe("QUALITY_CHECK");
        const decided = await prisma.itemStockMovement.findMany({ where: { item_id: flow.po.item_ids[0]!, stock_condition: { in: ["GOOD", "REJECT"] } } });
        expect(new Set(decided.map((movement) => movement.posting_group_id)).size).toBe(1);
        const decision = await prisma.qCDecision.findFirstOrThrow({ where: { lot_id: lot.id } });
        expect(decision.posting_group_id).toBe(decided[0]!.posting_group_id);
        // REJECT opens no supplier obligation and no claim on a COUNT lot without a coverage change (QC-20).
        expect(await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: flow.po.po_id } })).toBe(coverageRows);
    });

    test("BR2: the quantities post in the item unit: a lot of 50 ROLL of 2 PCS each, GOOD 30 and REJECT 10, moves 60 and 20 PCS", async () => {
        const flow = await countedFlow([50], [0], 2);
        expect(await qcStockOf(flow)).toEqual({ hold: 100, good: 0, reject: 0 });

        await decide(flow, { good: 30, reject: 10, reason: "Rusak" });

        expect(await qcStockOf(flow)).toEqual({ hold: 20, good: 60, reject: 20 });
        expect(await lotState(flow)).toMatchObject({ good: 30, reject: 10, hold: 10 });
    });

    test("a counted lot is decided while another lot is still in QUANTITY_CHECK", async () => {
        const flow = await countedFlow([40, 60], [0]);

        const { incoming } = await decide(flow, { good: 40, reject: 0 });

        expect(await lotState(flow, "B-1")).toMatchObject({ good: 40, hold: 0 });
        expect(await lotState(flow, "B-2")).toMatchObject({ hold: 60, counted_at: null });
        expect(incoming.status).toBe("QUANTITY_CHECK");
        expect(await qcStockOf(flow)).toEqual({ hold: 60, good: 40, reject: 0 });
    });

    test("a decision cannot exceed the free HOLD of the lot (QC-09), and a refused one posts nothing", async () => {
        const flow = await countedFlow([100]);

        await expect(decide(flow, { good: 90, reject: 11, reason: "Rusak" })).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT", statusCode: 400 });
        expect(await qcStockOf(flow)).toEqual({ hold: 100, good: 0, reject: 0 });
        const { incoming } = await decide(flow, { good: 100, reject: 0 });

        expect(incoming.status).toBe("INSPECTION_COMPLETED");
        await expect(decide(flow, { good: 1, reject: 0 })).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
        expect(await qcStockOf(flow)).toEqual({ hold: 0, good: 100, reject: 0 });
    });

    test("an identical retry replays; key reuse and stale versions are rejected (QC-22)", async () => {
        const flow = await countedFlow([100]);
        const before = await lotState(flow);
        const lot = await lotOf(flow);
        const { incoming } = await versionsOf(flow);
        const slug = await slugOf(flow);
        const sent = (row: SplitRow, key: string, version = incoming) => recordSplit(slug, { ...splitBody(version, lot, row), idempotency_key: key }, SYSTEM_ACTOR);
        const key = crypto.randomUUID();

        await sent({ good: 50, reject: 0 }, key);
        const retry = await sent({ good: 50, reject: 0 }, key);

        expect(retry.replayed).toBe(true);
        expect(await prisma.qCDecision.count({ where: { lot_id: lot.id } })).toBe(1);
        await expect(sent({ good: 40, reject: 0 }, key)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
        await expect(sent({ good: 10, reject: 0 }, crypto.randomUUID())).rejects.toMatchObject({ code: "STALE_VERSION" });
        expect((await lotState(flow)).version).toBe(before.version + 1);
        expect(await qcStockOf(flow)).toEqual({ hold: 50, good: 50, reject: 0 });
    });

    test("T07 held lock: two decisions that wait for the same lot give one decision and one posting; the other sees the new version", async () => {
        const flow = await countedFlow([100]);
        const lot = await lotOf(flow);
        const held = await holdLotLock(lot.id);
        const versions = await versionsOf(flow);
        const slug = await slugOf(flow);
        const current = await lotOf(flow);
        const run = (key: string) => recordSplit(slug, { ...splitBody(versions.incoming, current, { good: 60, reject: 0 }), idempotency_key: key }, SYSTEM_ACTOR)
            .then((value) => ({ ok: value }), (error: unknown) => ({ error }));

        const a = run(crypto.randomUUID());
        await waitForLockWaiters(1);
        const b = run(crypto.randomUUID());
        await waitForLockWaiters(2);
        await held.release();
        const results = await Promise.all([a, b]);

        expect(results.filter((result) => "ok" in result)).toHaveLength(1);
        const refused = results.find((result) => "error" in result);
        expect(refused).toMatchObject({ error: { code: expect.stringMatching(/^(STALE_VERSION|STOCK_INSUFFICIENT)$/) } });
        expect(await prisma.qCDecision.count({ where: { lot_id: lot.id, result: "DECIDED" } })).toBe(1);
        expect(await qcStockOf(flow)).toEqual({ hold: 40, good: 60, reject: 0 });
    });
});

describe("a lot at its destination (DIRECT, BR13, BR17, BR18): only the rejected part moves, GOOD → REJECT there", () => {
    test("REJECT 10 of a lot of 100 whose goods are GOOD at the destination moves GOOD −10 and REJECT +10 at the destination, and nothing at Gudang QC", async () => {
        const flow = await countedFlow([100], [0]);
        const lot = await lotOf(flow);
        // The goods are at the destination: the lot stays undecided (hold_qty 100) with the stock there as GOOD (lot-release BR3).
        await prisma.$transaction((tx) => postQcLotStock(tx, [
            { lot_id: lot.id, warehouse_id: flow.po.qc_warehouse_id, stock_condition: "HOLD", delta: -100 },
            { lot_id: lot.id, warehouse_id: flow.po.warehouse_id, stock_condition: "GOOD", delta: 100 },
        ], { actor: "test", reason: "lot at destination" }));
        await prisma.qCLot.update({ where: { id: lot.id }, data: { stock_place: "DESTINATION", destination_warehouse_id: flow.po.warehouse_id } });

        await decide(flow, { good: 90, reject: 10, reason: "Rusak" });

        expect(await stockOf(flow, flow.po.warehouse_id, "GOOD")).toBe(90);
        expect(await stockOf(flow, flow.po.warehouse_id, "REJECT")).toBe(10);
        expect(await qcStockOf(flow)).toEqual({ hold: 0, good: 0, reject: 0 });
        expect(await lotState(flow)).toMatchObject({ good: 90, reject: 10, hold: 0 });
    });
});

describe("QC decision correction (Q08 step 4)", () => {
    test("a decision reversal moves GOOD and REJECT back to HOLD once", async () => {
        const flow = await countedFlow([100]);
        await decide(flow, { good: 70, reject: 30, reason: "Rusak" });
        const slug = await slugOf(flow);
        const decision = await prisma.qCDecision.findFirstOrThrow({ where: { incoming_id: flow.incoming_id } });
        const { expected_version } = await versionsOf(flow);
        const input = { expected_version, idempotency_key: crypto.randomUUID(), correction_kind: "DECISION" as const, source_event_slug: decision.slug, reason: "Salah input" };

        const { incoming } = await incomingService.correct(slug, input, SYSTEM_ACTOR);

        expect(await lotState(flow)).toMatchObject({ good: 0, reject: 0, hold: 100 });
        expect(incoming.status).toBe("QUALITY_CHECK");
        expect(await qcStockOf(flow)).toEqual({ hold: 100, good: 0, reject: 0 });
        const correction = await prisma.qCIncomingCorrection.findFirstOrThrow({ where: { decision_id: decision.id } });
        expect(correction.posting_group_id).not.toBeNull();
        await expect(incomingService.correct(slug, { ...input, idempotency_key: crypto.randomUUID(), expected_version: incoming.version }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        expect(await qcStockOf(flow)).toEqual({ hold: 100, good: 0, reject: 0 });
    });

    test("the reversal of a decision at the destination returns the rejected part REJECT → GOOD there", async () => {
        const flow = await countedFlow([100], [0]);
        const lot = await lotOf(flow);
        await prisma.$transaction((tx) => postQcLotStock(tx, [
            { lot_id: lot.id, warehouse_id: flow.po.qc_warehouse_id, stock_condition: "HOLD", delta: -100 },
            { lot_id: lot.id, warehouse_id: flow.po.warehouse_id, stock_condition: "GOOD", delta: 100 },
        ], { actor: "test", reason: "lot at destination" }));
        await prisma.qCLot.update({ where: { id: lot.id }, data: { stock_place: "DESTINATION", destination_warehouse_id: flow.po.warehouse_id } });
        await decide(flow, { good: 90, reject: 10, reason: "Rusak" });
        const slug = await slugOf(flow);
        const decision = await prisma.qCDecision.findFirstOrThrow({ where: { incoming_id: flow.incoming_id } });

        await incomingService.correct(slug, {
            expected_version: (await versionsOf(flow)).expected_version, idempotency_key: crypto.randomUUID(), correction_kind: "DECISION",
            source_event_slug: decision.slug, reason: "Salah input",
        }, SYSTEM_ACTOR);

        expect(await stockOf(flow, flow.po.warehouse_id, "GOOD")).toBe(100);
        expect(await stockOf(flow, flow.po.warehouse_id, "REJECT")).toBe(0);
        expect(await qcStockOf(flow)).toEqual({ hold: 0, good: 0, reject: 0 });
    });

    test("an allocation of the GOOD quantity blocks an unsafe decision reversal", async () => {
        const flow = await countedFlow([100]);
        await decide(flow, { good: 100, reject: 0 });
        const lot = await lotOf(flow);
        // An allocation reserves 30 GOOD (written directly).
        await prisma.qCLot.update({ where: { id: lot.id }, data: { allocated_good_qty: 30 } });
        const slug = await slugOf(flow);
        const decision = await prisma.qCDecision.findFirstOrThrow({ where: { incoming_id: flow.incoming_id } });

        await expect(incomingService.correct(slug, {
            expected_version: (await versionsOf(flow)).expected_version, idempotency_key: crypto.randomUUID(), correction_kind: "DECISION",
            source_event_slug: decision.slug, reason: "Salah input",
        }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_DOWNSTREAM_EXISTS" });

        expect(await qcStockOf(flow)).toEqual({ hold: 0, good: 100, reject: 0 });
    });

    test("T07 held lock: a decision reversal that waits behind a lot holder sees the allocation that committed first and posts nothing", async () => {
        const flow = await countedFlow([100]);
        await decide(flow, { good: 100, reject: 0 });
        const lot = await lotOf(flow);
        const slug = await slugOf(flow);
        const decision = await prisma.qCDecision.findFirstOrThrow({ where: { incoming_id: flow.incoming_id } });
        const request = {
            expected_version: (await versionsOf(flow)).expected_version, idempotency_key: crypto.randomUUID(), correction_kind: "DECISION" as const,
            source_event_slug: decision.slug, reason: "Salah input",
        };
        const held = await holdLotLock(lot.id, { allocated_good_qty: 30 });

        const correcting = incomingService.correct(slug, request, SYSTEM_ACTOR).then((value) => ({ ok: value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await held.release();

        expect(await correcting).toMatchObject({ error: { code: "QC_DOWNSTREAM_EXISTS" } });
        expect(await qcStockOf(flow)).toEqual({ hold: 0, good: 100, reject: 0 });
        expect(await prisma.qCIncomingCorrection.count({ where: { decision_id: decision.id } })).toBe(0);
    });
});
