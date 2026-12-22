import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { QC_BATCH_EQUALS_INTERNAL_MESSAGE, QC_INTERNAL_BATCH_REQUIRED_MESSAGE } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { changeSupplierBatches } from "../../../modules/application/qc/incoming/incoming.supplier-batch.service.js";
import { internalBatchHead } from "../../../modules/application/qc/incoming/internal/incoming-internal-batch.shared.js";
import { qcRequestHash } from "../../../modules/application/qc/internal/qc.shared.js";
import { holdLock, waitForLockWaiters, waitUntil } from "../../fixtures/race.js";
import { seedItemQcContext, shipToQc, type ItemQcContext } from "../qc-item.fixture.js";
import { jakartaDate, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupItemIncoming } from "./incoming.item-cleanup.fixture.js";
import { auth, BASE, routeTokens, sendReceive, token } from "./incoming.routes.fixture.js";

// Terima Fisik with the internal batch number (final-decision BR56–BR59, api.md → Internal batch number, flow.md → Internal batch
// number, plan T9). The suggestion endpoint is T10; the batch change is T12.
// Back-merge T6: the Incoming comes from the shipment save of an item PO (`shipToQc`, with its Surat Jalan and Packing List files);
// the LEGACY create service is gone on staging. The HOLD of a receive is on the item ledger at Gudang QC (back-merge BR2).
beforeEach(cleanupItemIncoming);
afterEach(cleanupItemIncoming);

const NUMBER = "SJ-2612-IMP-001";

type Row = { index?: number; qty: number; batch?: string; absent?: true; boxes?: Array<[count: number, content: number]> };
type Versions = { version: number; po: { version: number } };

/** An Incoming of one item PO from the shipment save, with a Surat Jalan file and a Packing List file; `sjQty` by PO line. */
const legacyArrival = (ctx: ItemQcContext, sjQty: number[]) => shipToQc(ctx, sjQty);

/** An Incoming of 60 per PO line from the shipment save, with its shipment (the old `createArrivalWithFile`). */
const arrivalWithShipment = async (ctx: ItemQcContext) => {
    const incoming = await shipToQc(ctx, ctx.po.po_item_slugs.map(() => 60));
    const { tracking_shipment: shipment } = await prisma.qCIncoming.findUniqueOrThrow({
        where: { slug: incoming.slug }, select: { tracking_shipment: { select: { slug: true } } },
    });
    return { incoming, shipment: shipment! };
};

/** The HOLD of item 0 at Gudang QC on the item ledger; null without a row. */
const holdAtQc = async (ctx: ItemQcContext): Promise<number | null> => {
    const row = await prisma.itemStockBalance.findUnique({
        where: { item_id_warehouse_id_stock_condition: { item_id: ctx.po.item_ids[0]!, warehouse_id: ctx.qcWarehouse.id, stock_condition: "HOLD" } },
        select: { qty: true },
    });
    return row === null ? null : Number(row.qty);
};

const receiveBody = (ctx: ItemQcContext, incoming: Versions, rows: Row[], extra: { internal_batch_number?: string; idempotency_key?: string } = {}) => ({
    expected_version: incoming.version,
    expected_po_version: incoming.po.version,
    idempotency_key: extra.idempotency_key ?? crypto.randomUUID(),
    received_on: jakartaDate(),
    ...(extra.internal_batch_number !== undefined && { internal_batch_number: extra.internal_batch_number }),
    items: rows.map((row) => ({
        po_item_slug: ctx.po.po_item_slugs[row.index ?? 0]!,
        received_qty: row.qty,
        ...(row.batch !== undefined && { supplier_batch: row.batch }),
        ...(row.absent && { supplier_batch_absent: true as const }),
        ...(row.boxes && { packing_lines: row.boxes.map(([box_count, box_content_qty]) => ({ box_count, box_content_qty })) }),
    })),
});

/** The stored number of an Incoming and its lots, in lot code order. */
const storedOf = (slug: string) => prisma.qCIncoming.findUniqueOrThrow({
    where: { slug },
    select: {
        status: true,
        internal_batch_number: true,
        lots: { select: { supplier_batch: true, supplier_batch_internal: true, received_qty: true }, orderBy: { lot_code: "asc" } },
    },
});

/** Nothing of a refused receive exists: no lot, no receipt, no HOLD stock, no number, the Incoming still waits. */
const expectNothingReceived = async (ctx: ItemQcContext, slug: string): Promise<void> => {
    expect(await storedOf(slug)).toEqual({ status: "AWAITING_RECEIPT", internal_batch_number: null, lots: [] });
    expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
    expect(await holdAtQc(ctx)).toBeNull();
};

const takenErrorOf = (number: string) => ({
    statusCode: 400, code: "QC_INTERNAL_BATCH_TAKEN", details: [{ path: ["internal_batch_number"], message: `Nomor ${number} sudah dipakai` }],
});
const takenError = takenErrorOf(NUMBER);

// ─── Held-lock races (backend-testing → integrity.md, Pattern B; L036, L042, L153) ───
/**
 * Sessions that wait now on the number lock of flow.md step 2 (`advisory`), or on the transaction of another writer, as a write at
 * the unique index of I18 does (`transactionid`).
 */
async function waitersOn(event: "advisory" | "transactionid"): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND wait_event = ${event}`;
    return row?.waiting ?? 0;
}

/** The number lock of flow.md step 2, taken by a test transaction. */
const takeNumberLock = async (tx: Prisma.TransactionClient, number: string): Promise<void> => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`qc-internal-batch:${number}`}))`;
};

/**
 * Starts the calls while a test transaction holds a lock, waits until `ready`, then releases the lock. The release and the settle
 * of every call run in `finally`, so a setup timeout never leaves a call running into the fixture cleanup (T06).
 */
async function settleUnderHeldLock(
    take: (tx: Prisma.TransactionClient) => Promise<void>, start: () => Array<Promise<unknown>>, ready: () => Promise<void>,
): Promise<Array<PromiseSettledResult<unknown>>> {
    const holder = await holdLock(take);
    let settled: Promise<Array<PromiseSettledResult<unknown>>> = Promise.resolve([]);
    try {
        settled = Promise.allSettled(start());
        await ready();
    } finally {
        // A failed holder commit rejects release(); the nested finally still settles every call and keeps the release error.
        try {
            await holder.release();
        } finally {
            await settled;
        }
    }
    return settled;
}

describe("Terima Fisik stores the internal batch number (BR56, BR57)", () => {
    test("AC78: two items with Tidak ada batch share one number; both lots have the mark and the Incoming stores it", async () => {
        const ctx = await seedItemQcContext({ ordered: [100, 50], category: "IMPORT" });
        const incoming = await legacyArrival(ctx, [100, 50]);

        const { incoming: received } = await incomingService.receive(incoming.slug, receiveBody(ctx, incoming, [
            { index: 0, qty: 100, absent: true, boxes: [[4, 25]] },
            { index: 1, qty: 50, absent: true, boxes: [[2, 25]] },
        ], { internal_batch_number: NUMBER }), SYSTEM_ACTOR);

        expect(received.status).toBe("QUANTITY_CHECK");
        expect(await storedOf(incoming.slug)).toEqual({
            status: "QUANTITY_CHECK",
            internal_batch_number: NUMBER,
            lots: [
                { supplier_batch: NUMBER, supplier_batch_internal: true, received_qty: new Prisma.Decimal(100) },
                { supplier_batch: NUMBER, supplier_batch_internal: true, received_qty: new Prisma.Decimal(50) },
            ],
        });
    });

    test("AC82: a changed number SJ-2612-IMP-GDG1 is stored with the mark; a supplier batch row of the same item stays unmarked", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await legacyArrival(ctx, [100]);

        await incomingService.receive(incoming.slug, receiveBody(ctx, incoming, [
            { qty: 40, batch: "B-2411" },
            { qty: 60, absent: true },
        ], { internal_batch_number: "SJ-2612-IMP-GDG1" }), SYSTEM_ACTOR);

        const stored = await storedOf(incoming.slug);
        expect(stored.internal_batch_number).toBe("SJ-2612-IMP-GDG1");
        expect(stored.lots.map((lot) => [lot.supplier_batch, lot.supplier_batch_internal, Number(lot.received_qty)])).toEqual([
            ["B-2411", false, 40],
            ["SJ-2612-IMP-GDG1", true, 60],
        ]);
    });

    test("ASSUMPTION 3: a supplier batch equal to the internal number answers 422 at the row, and nothing is received", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await legacyArrival(ctx, [100]);

        await expect(incomingService.receive(incoming.slug, receiveBody(ctx, incoming, [
            { qty: 40, batch: NUMBER },
            { qty: 60, absent: true },
        ], { internal_batch_number: NUMBER }), SYSTEM_ACTOR)).rejects.toMatchObject({
            statusCode: 422, details: [{ path: ["items", 0, "supplier_batch"], message: QC_BATCH_EQUALS_INTERNAL_MESSAGE }],
        });

        await expectNothingReceived(ctx, incoming.slug);
    });

    test("BR57: a direct service call with a Tidak ada batch row and no internal number answers 422 at internal_batch_number, and nothing is received", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await legacyArrival(ctx, [100]);

        await expect(incomingService.receive(incoming.slug, receiveBody(ctx, incoming, [{ qty: 100, absent: true }]), SYSTEM_ACTOR)).rejects.toMatchObject({
            statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["internal_batch_number"], message: QC_INTERNAL_BATCH_REQUIRED_MESSAGE }],
        });

        await expectNothingReceived(ctx, incoming.slug);
    });

    test.each([
        ["Incoming", (incoming: Versions): Versions => ({ ...incoming, version: incoming.version - 1 })],
        ["PO", (incoming: Versions): Versions => ({ ...incoming, po: { version: incoming.po.version - 1 } })],
    ] as const)("AB28: a stale %s version with a supplier batch equal to the internal number answers 409 STALE_VERSION before the number checks", async (_, stale) => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await legacyArrival(ctx, [100]);

        await expect(incomingService.receive(incoming.slug, receiveBody(ctx, stale(incoming), [
            { qty: 40, batch: NUMBER },
            { qty: 60, absent: true },
        ], { internal_batch_number: NUMBER }), SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

        await expectNothingReceived(ctx, incoming.slug);
    });
});

describe("a taken internal batch number is refused (BR59)", () => {
    test("AC80: a number of another Incoming answers 400 QC_INTERNAL_BATCH_TAKEN at the field; no lot, receipt, stock, or shipment arrival", async () => {
        const owner = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const ownerIncoming = await legacyArrival(owner, [100]);
        await incomingService.receive(ownerIncoming.slug, receiveBody(owner, ownerIncoming, [{ qty: 100, absent: true }], { internal_batch_number: NUMBER }), SYSTEM_ACTOR);
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const { incoming, shipment } = await arrivalWithShipment(ctx);
        const shipmentBefore = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: shipment.slug }, select: { arrived_on: true, revision: true } });

        await expect(incomingService.receive(incoming.slug, receiveBody(ctx, incoming, [{ qty: 60, absent: true }], { internal_batch_number: NUMBER }), SYSTEM_ACTOR))
            .rejects.toMatchObject(takenError);

        await expectNothingReceived(ctx, incoming.slug);
        expect(await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: shipment.slug }, select: { arrived_on: true, revision: true } }))
            .toEqual({ arrived_on: null, revision: shipmentBefore.revision });
        expect((await storedOf(ownerIncoming.slug)).internal_batch_number).toBe(NUMBER);
    });

    test("AC81, AB28: two receives of two IMPORT POs with one number in parallel: one stores it, the other gets exactly QC_INTERNAL_BATCH_TAKEN and changes nothing", async () => {
        const first = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const contexts = [first, await seedItemQcContext({ ordered: [100], category: "IMPORT", base: first })];
        const arrivals = [await arrivalWithShipment(contexts[0]!), await arrivalWithShipment(contexts[1]!)];
        const shipmentRevisions = await Promise.all(arrivals.map(({ shipment }) => prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: shipment.slug }, select: { revision: true } })));
        // Both requests wait on the advisory lock of the number, after their own PO, shipment, and Incoming locks (flow.md step 2).
        const results = await settleUnderHeldLock(
            (tx) => takeNumberLock(tx, NUMBER),
            () => arrivals.map(({ incoming }, index) => incomingService.receive(
                incoming.slug, receiveBody(contexts[index]!, incoming, [{ qty: 60, absent: true }], { internal_batch_number: NUMBER }), SYSTEM_ACTOR,
            )),
            () => waitUntil(async () => (await waitersOn("advisory")) >= 2, "two receives at the number lock"),
        );

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const loserIndex = results.findIndex((result) => result.status === "rejected");
        expect((results[loserIndex] as PromiseRejectedResult).reason).toMatchObject(takenError);
        const winnerIndex = 1 - loserIndex;
        expect((await storedOf(arrivals[winnerIndex]!.incoming.slug)).internal_batch_number).toBe(NUMBER);
        const loser = contexts[loserIndex]!;
        await expectNothingReceived(loser, arrivals[loserIndex]!.incoming.slug);
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: loser.po.po_id }, select: { version: true } })).toEqual({ version: arrivals[loserIndex]!.incoming.po.version });
        expect(await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: arrivals[loserIndex]!.shipment.slug }, select: { arrived_on: true, revision: true } }))
            .toEqual({ arrived_on: null, revision: shipmentRevisions[loserIndex]!.revision });
    });

    test("AB28: two Incomings of one PO with the same PO version and number in parallel: one succeeds, the other 409 STALE_VERSION before the number check", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const first = await legacyArrival(ctx, [50]);
        const second = await legacyArrival(ctx, [50]);
        const poVersion = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { version: true } })).version;
        const results = await settleUnderHeldLock(
            async (tx) => { await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${ctx.po.po_id} FOR UPDATE`; },
            () => [first, second].map((incoming) => incomingService.receive(
                incoming.slug, receiveBody(ctx, { version: incoming.version, po: { version: poVersion } }, [{ qty: 50, absent: true }], { internal_batch_number: NUMBER }), SYSTEM_ACTOR,
            )),
            () => waitForLockWaiters(2),
        );

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const loserIndex = results.findIndex((result) => result.status === "rejected");
        expect((results[loserIndex] as PromiseRejectedResult).reason).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
        expect(await holdAtQc(ctx)).toBe(50);
        expect(await storedOf([first, second][loserIndex]!.slug)).toEqual({ status: "AWAITING_RECEIPT", internal_batch_number: null, lots: [] });
    });
});

describe("a receive and an Ubah Terima Fisik save race for one number (BR59, BR61; plan T12)", () => {
    const IMPORT_RECEIVER = [PERMISSIONS.qc.incomingReceive, PERMISSIONS.qc.categoryImportRead, PERMISSIONS.purchase.importReceive];

    test("AC81: a receive and a batch change of two Incomings with one number in parallel: one winner; the loser gets QC_INTERNAL_BATCH_TAKEN and changes nothing; its fresh suggestion is -002", async () => {
        // The head of the receipt month (BR58): SJ-2612-IMP- on 2026-12-21. Both Incomings receive today.
        const head = internalBatchHead("IMPORT", jakartaDate());
        const number = `${head}001`;
        const waitingCtx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const receivedCtx = await seedItemQcContext({ ordered: [100], category: "IMPORT", base: waitingCtx });
        const waiting = await legacyArrival(waitingCtx, [100]);
        const received = await legacyArrival(receivedCtx, [100]);
        await incomingService.receive(received.slug, receiveBody(receivedCtx, received, [{ qty: 100 }]), SYSTEM_ACTOR);
        const openLot = await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug: received.slug } }, select: { id: true, slug: true } });
        // Both requests wait on the advisory lock of the number, after their own Incoming (and lot) locks (flow.md step 2).
        const results = await settleUnderHeldLock(
            (tx) => takeNumberLock(tx, number),
            () => [
                incomingService.receive(waiting.slug, receiveBody(waitingCtx, waiting, [{ qty: 100, absent: true }], { internal_batch_number: number }), SYSTEM_ACTOR),
                changeSupplierBatches(received.slug, {
                    idempotency_key: crypto.randomUUID(),
                    internal_batch_number: number,
                    lots: [{ lot_slug: openLot.slug, expected_supplier_batch: null, supplier_batch_absent: true }],
                }, SYSTEM_ACTOR),
            ],
            () => waitUntil(async () => (await waitersOn("advisory")) >= 2, "a receive and a batch change at the number lock"),
        );

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const loserIndex = results.findIndex((result) => result.status === "rejected");
        expect((results[loserIndex] as PromiseRejectedResult).reason).toMatchObject(takenErrorOf(number));
        const receiver = await token(IMPORT_RECEIVER);
        if (loserIndex === 0) {
            await expectNothingReceived(waitingCtx, waiting.slug);
            expect(await storedOf(received.slug)).toMatchObject({ internal_batch_number: number, lots: [{ supplier_batch: number, supplier_batch_internal: true }] });
        } else {
            expect(await storedOf(received.slug)).toMatchObject({ internal_batch_number: null, lots: [{ supplier_batch: null, supplier_batch_internal: false }] });
            expect(await prisma.qCLotBatchChange.count({ where: { lot_id: openLot.id } })).toBe(0);
            expect(await prisma.qCAuditEvent.count({ where: { incoming: { slug: received.slug }, source_type: "QC_SUPPLIER_BATCH" } })).toBe(0);
            expect((await storedOf(waiting.slug)).internal_batch_number).toBe(number);
        }
        // A fresh read for the loser: before its receipt with the receipt date, after it from the stored date (api.md → Suggestion read).
        const loserPath = loserIndex === 0
            ? `${BASE}/${waiting.slug}/internal-batch-suggestion?received_on=${jakartaDate()}`
            : `${BASE}/${received.slug}/internal-batch-suggestion`;
        const suggestion = await app.request(loserPath, { headers: auth(receiver) });
        expect(suggestion.status).toBe(200);
        expect(((await suggestion.json()) as { data: unknown }).data).toEqual({ number: `${head}002`, stored: false });
    });
});

describe("a write that meets the unique index of I18 answers QC_INTERNAL_BATCH_TAKEN (BR59, N4, E03)", () => {
    /**
     * Another Incoming takes the number in a test transaction without the number lock. The read of flow.md step 2 does not see the
     * uncommitted owner, so the command reaches its own write, which waits at the unique index until the holder commits.
     */
    const ownerWithoutNumberLock = async (number: string) => {
        const owner = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const ownerIncoming = await legacyArrival(owner, [100]);
        return {
            slug: ownerIncoming.slug,
            take: async (tx: Prisma.TransactionClient): Promise<void> => {
                await tx.qCIncoming.update({ where: { slug: ownerIncoming.slug }, data: { internal_batch_number: number } });
            },
        };
    };
    const writeAtUniqueIndex = () => waitUntil(async () => (await waitersOn("transactionid")) >= 1, "the write at the unique index");

    test("receive: the number committed by a writer without the number lock answers 400 QC_INTERNAL_BATCH_TAKEN at the field; nothing is received", async () => {
        const owner = await ownerWithoutNumberLock(NUMBER);
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await legacyArrival(ctx, [100]);

        const [result] = await settleUnderHeldLock(
            owner.take,
            () => [incomingService.receive(incoming.slug, receiveBody(ctx, incoming, [{ qty: 100, absent: true }], { internal_batch_number: NUMBER }), SYSTEM_ACTOR)],
            writeAtUniqueIndex,
        );

        expect(result?.status).toBe("rejected");
        expect((result as PromiseRejectedResult).reason).toMatchObject(takenError);
        await expectNothingReceived(ctx, incoming.slug);
        expect((await storedOf(owner.slug)).internal_batch_number).toBe(NUMBER);
    });

    test("batch change: the number committed by a writer without the number lock answers 400 QC_INTERNAL_BATCH_TAKEN at the field; the lot keeps no batch", async () => {
        const owner = await ownerWithoutNumberLock(NUMBER);
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await legacyArrival(ctx, [100]);
        await incomingService.receive(incoming.slug, receiveBody(ctx, incoming, [{ qty: 100 }]), SYSTEM_ACTOR);
        const openLot = await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug: incoming.slug } }, select: { id: true, slug: true } });

        const [result] = await settleUnderHeldLock(
            owner.take,
            () => [changeSupplierBatches(incoming.slug, {
                idempotency_key: crypto.randomUUID(),
                internal_batch_number: NUMBER,
                lots: [{ lot_slug: openLot.slug, expected_supplier_batch: null, supplier_batch_absent: true }],
            }, SYSTEM_ACTOR)],
            writeAtUniqueIndex,
        );

        expect(result?.status).toBe("rejected");
        expect((result as PromiseRejectedResult).reason).toMatchObject(takenError);
        expect(await storedOf(incoming.slug)).toMatchObject({ internal_batch_number: null, lots: [{ supplier_batch: null, supplier_batch_internal: false }] });
        expect(await prisma.qCLotBatchChange.count({ where: { lot_id: openLot.id } })).toBe(0);
        expect(await prisma.qCAuditEvent.count({ where: { incoming: { slug: incoming.slug }, source_type: "QC_SUPPLIER_BATCH" } })).toBe(0);
        expect((await storedOf(owner.slug)).internal_batch_number).toBe(NUMBER);
    });
});

describe("the receive replay with the internal batch number (S11, AB31)", () => {
    test("AB31: a resend replays after another Incoming took the next number; another number or another mark under the key answers 409", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await legacyArrival(ctx, [100]);
        const key = crypto.randomUUID();
        const body = receiveBody(ctx, incoming, [{ qty: 100, absent: true }], { internal_batch_number: NUMBER, idempotency_key: key });
        const first = await incomingService.receive(incoming.slug, body, SYSTEM_ACTOR);
        const other = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const otherIncoming = await legacyArrival(other, [100]);
        await incomingService.receive(otherIncoming.slug, receiveBody(other, otherIncoming, [{ qty: 100, absent: true }], { internal_batch_number: "SJ-2612-IMP-002" }), SYSTEM_ACTOR);

        const retry = await incomingService.receive(incoming.slug, body, SYSTEM_ACTOR);

        expect(retry).toEqual({ incoming: first.incoming, replayed: true });
        expect((await storedOf(incoming.slug)).lots).toHaveLength(1);
        await expect(incomingService.receive(incoming.slug, { ...body, internal_batch_number: "SJ-2612-IMP-003" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        const unmarked = receiveBody(ctx, incoming, [{ qty: 100 }], { idempotency_key: key });
        await expect(incomingService.receive(incoming.slug, unmarked, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
    });

    test("AB31: a marked row and an unmarked row without a batch of one item hash apart from their order", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await legacyArrival(ctx, [100]);
        const key = crypto.randomUUID();
        const body = receiveBody(ctx, incoming, [{ qty: 40 }, { qty: 60, absent: true }], { internal_batch_number: NUMBER, idempotency_key: key });
        await incomingService.receive(incoming.slug, body, SYSTEM_ACTOR);

        const reordered = { ...body, items: [body.items[1]!, body.items[0]!] };
        expect((await incomingService.receive(incoming.slug, reordered, SYSTEM_ACTOR)).replayed).toBe(true);
        const swapped = receiveBody(ctx, incoming, [{ qty: 60 }, { qty: 40, absent: true }], { internal_batch_number: NUMBER, idempotency_key: key });
        await expect(incomingService.receive(incoming.slug, swapped, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("AB31: a request body from before the change keeps the stored hash of the old rule and replays", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await legacyArrival(ctx, [100]);
        const body = receiveBody(ctx, incoming, [{ qty: 60, batch: "B-2", boxes: [[3, 20]] }, { qty: 40 }]);
        // The hash of the receive before the change (incoming.receive.service.ts at ed062d6ff, lines 89–99 and 137–145).
        const legacyItems = body.items.map((item) => ({
            po_item_slug: item.po_item_slug,
            received_qty: new Prisma.Decimal(item.received_qty).toFixed(2),
            over_receipt_reason: null,
            supplier_batch: item.supplier_batch ?? null,
            ...(item.packing_lines && { packing_lines: item.packing_lines.map((line) => ({ box_content_qty: new Prisma.Decimal(line.box_content_qty).toFixed(2), box_count: line.box_count })) }),
        })).sort((left, right) => `${left.po_item_slug}|${left.supplier_batch ?? ""}`.localeCompare(`${right.po_item_slug}|${right.supplier_batch ?? ""}`));
        const legacyHash = qcRequestHash({
            slug: incoming.slug, expected_version: body.expected_version, expected_po_version: body.expected_po_version,
            received_on: body.received_on, notes: null, items: legacyItems,
        });

        await incomingService.receive(incoming.slug, body, SYSTEM_ACTOR);

        const event = await prisma.qCAuditEvent.findFirstOrThrow({ where: { idempotency_key: body.idempotency_key }, select: { request_hash: true } });
        expect(event.request_hash).toBe(legacyHash);
        expect((await incomingService.receive(incoming.slug, body, SYSTEM_ACTOR)).replayed).toBe(true);
        expect(await prisma.qCLot.count({ where: { incoming: { slug: incoming.slug } } })).toBe(2);
    });
});

describe("POST /qc/incoming/:slug/receive refuses a forged mark (AC87, AB29)", () => {
    test("AC87: a row with supplier_batch and supplier_batch_absent, and a row-level internal_batch_number, each answer 422 at the row; nothing is written", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const tokens = await routeTokens();
        const incoming = await legacyArrival(ctx, [100]);
        const path = `${BASE}/${incoming.slug}/receive`;
        const base = receiveBody(ctx, incoming, [{ qty: 100 }], { internal_batch_number: NUMBER });
        const bodies = [
            { ...base, items: [{ ...base.items[0]!, supplier_batch: "B-2411", supplier_batch_absent: true }] },
            { ...base, items: [{ ...base.items[0]!, supplier_batch_absent: true, internal_batch_number: "SJ-2612-IMP-002" }] },
        ];

        for (const payload of bodies) {
            const response = await sendReceive(tokens.local, path, payload);
            expect(response.status).toBe(422);
            const error = await response.json() as { details: Array<{ path: unknown[] }> };
            expect(error.details.map((detail) => detail.path.slice(0, 2))).toEqual([["items", 0]]);
        }

        await expectNothingReceived(ctx, incoming.slug);
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug: incoming.slug }, document_type: "DELIVERY_NOTE" } })).toBe(1);
    });

    test("ASSUMPTION 3: the route answers 422 at items.0.supplier_batch for a batch equal to the internal number", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const tokens = await routeTokens();
        const incoming = await legacyArrival(ctx, [100]);
        const payload = receiveBody(ctx, incoming, [{ qty: 40, batch: NUMBER }, { qty: 60, absent: true }], { internal_batch_number: NUMBER });

        const response = await sendReceive(tokens.local, `${BASE}/${incoming.slug}/receive`, payload);

        expect(response.status).toBe(422);
        expect(((await response.json()) as { details: Array<{ path: unknown[]; message: string }> }).details)
            .toEqual([expect.objectContaining({ path: ["items", 0, "supplier_batch"], message: QC_BATCH_EQUALS_INTERNAL_MESSAGE })]);
        await expectNothingReceived(ctx, incoming.slug);
    });

    test("a marked row through the route stores the number with the mark (201)", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const tokens = await routeTokens();
        const incoming = await legacyArrival(ctx, [100]);

        const response = await sendReceive(tokens.local, `${BASE}/${incoming.slug}/receive`, receiveBody(ctx, incoming, [{ qty: 100, absent: true }], { internal_batch_number: NUMBER }));

        expect(response.status).toBe(201);
        expect(await storedOf(incoming.slug)).toMatchObject({ internal_batch_number: NUMBER, lots: [{ supplier_batch: NUMBER, supplier_batch_internal: true }] });
    });
});
