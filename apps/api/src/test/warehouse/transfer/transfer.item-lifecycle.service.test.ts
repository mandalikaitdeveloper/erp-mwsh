import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as ledger from "../../../lib/item-stock-ledger.js";
import { transfers, rawTransfers } from "../../fixtures/transfer-api.js";
import { goodReservationOf } from "../../../modules/application/warehouse/stock/stock-read.shared.js";
import type { RequestStockTransferDTO, ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { actorOf, cleanupTransferFixtures, itemBalance, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { cleanupLegacyTransferCatalog, seedLegacyCatalog } from "../../fixtures/legacy-rows.js";

// S7c1 item transfer lifecycle (docs/modules/warehouse/transfer/flow.md → S7c1: Reservation lifecycle; item-stock README
// BR11, BR52, BR54). Submit, cancel, prepare, request-send, send, receipt, return, and loss of an ITEM document.

const U = {
    maker: actorOf("bbbbbbbb-0000-0000-0000-0000000010a1", "t10-maker@test.local"),
    preparer: actorOf("bbbbbbbb-0000-0000-0000-0000000010a2", "t10-preparer@test.local"),
    approver: actorOf("bbbbbbbb-0000-0000-0000-0000000010a3", "t10-approver@test.local"),
    sender: actorOf("bbbbbbbb-0000-0000-0000-0000000010a4", "t10-sender@test.local"),
    receiver: actorOf("bbbbbbbb-0000-0000-0000-0000000010a5", "t10-receiver@test.local"),
    checker: actorOf("bbbbbbbb-0000-0000-0000-0000000010a6", "t10-checker@test.local"),
};

let fx: TransferFixture;
let transit: { id: string };
beforeEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); fx = await seedTransferFixture(); transit = await ensureSystemWarehouse(); });
afterEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); });

const key = () => crypto.randomUUID();
const act = (over: { expected_version?: number; reason?: string } = {}) => ({ idempotency_key: key(), ...over });
type Line = { item: { id: string }; qty: number };
const draftBody = (lines: Line[]): RequestStockTransferDTO => ({
    entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
    items: lines.map((line) => ({ item_id: line.item.id, qty: line.qty })), idempotency_key: key(),
});
const draft = (lines: Line[]) => transfers.create(draftBody(lines), U.maker);
const lineIds = (detail: ResponseStockTransferDTO) => (detail.items ?? []).map((item) => item.id);
// Lines of one document share a created_at, so their order is not the request order (L293): map the quantity by item, not by position.
const prepare = (t: ResponseStockTransferDTO, quantities: number[], lines?: Line[], actor = U.preparer) =>
    transfers.prepare(t.slug, {
        items: (t.items ?? []).map((line) => ({ line_id: line.id, prepared_qty: quantities[lines ? lines.findIndex((entry) => entry.item.id === line.item?.id) : 0] ?? 0 })),
        expected_version: t.version, idempotency_key: key(),
    }, actor);

/** Takes a draft to READY_TO_SEND with the prepared quantities, through the send approval (the switch is on). */
async function ready(lines: Line[], quantities: number[]): Promise<ResponseStockTransferDTO> {
    const packing = await transfers.submit((await draft(lines)).slug, act(), U.maker);
    const prepared = await prepare(packing, quantities, lines);
    const pending = await transfers.requestSend(prepared.slug, act({ expected_version: prepared.version }), U.preparer);
    return transfers.approveSend(pending.slug, act({ expected_version: pending.version }), U.approver);
}
const sendIt = (t: ResponseStockTransferDTO) => transfers.send(t.slug, act({ expected_version: t.version }), U.sender);
const sourceOf = (item: { id: string }) => itemBalance(item.id, fx.source.id);
const transitOf = (item: { id: string }) => itemBalance(item.id, transit.id);
const destinationOf = (item: { id: string }) => itemBalance(item.id, fx.destination.id);
const movementCount = (itemId: string) => prisma.itemStockMovement.count({ where: { item_id: itemId } });
const statusOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug } })).status;
const reservedOfLines = async (slug: string) => (await prisma.stockTransferItem.findMany({ where: { transfer: { slug } } })).map((line) => line.reserved_qty.toNumber());
const receive = async (t: ResponseStockTransferDTO, qty: number) => {
    const saved = await transfers.saveReceipt(t.slug, { items: [{ line_id: lineIds(t)[0]!, qty }], expected_version: t.version, idempotency_key: key() }, U.receiver);
    const waiting = await prisma.stockTransferReceipt.findFirstOrThrow({ where: { transfer: { slug: t.slug }, status: "PENDING_APPROVAL" } });
    return transfers.approveReceipt(saved.slug, waiting.id, act({ expected_version: saved.version }), U.checker);
};

describe("AC12: Send posts the prepared quantity to Dalam Perjalanan, Receive posts it to the destination (BR11)", () => {
    test("GOOD 10, prepared 6: source 4, transit 6 with Tersedia 0; receive 6: transit 0, destination +6", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await ready([{ item: fx.itemRm, qty: 6 }], [6]);

        const sent = await sendIt(t);
        expect(sent).toMatchObject({ status: "IN_TRANSIT" });
        expect(sent.items?.[0]).toMatchObject({ prepared_qty: 6, sent_qty: 6, reserved_qty: 0 });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 4, reserved: 0 });
        const inTransit = await transitOf(fx.itemRm);
        expect(inTransit).toEqual({ qty: 6, reserved: 0 });
        // The system Warehouse is not STANDARD, so its Tersedia is 0 (api.md → S7c1 delta).
        const role = (await prisma.warehouse.findUniqueOrThrow({ where: { id: transit.id } })).stock_role;
        expect(goodReservationOf(inTransit.qty, inTransit.reserved, role === "STANDARD").available.toNumber()).toBe(0);

        const done = await receive(sent, 6);
        expect(done).toMatchObject({ status: "COMPLETED" });
        expect(await transitOf(fx.itemRm)).toEqual({ qty: 0, reserved: 0 });
        expect(await destinationOf(fx.itemRm)).toEqual({ qty: 6, reserved: 0 });
    });

    test("every movement of Send and receipt carries the stock_transfer_id; the opening balance has none", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await ready([{ item: fx.itemRm, qty: 6 }], [6]);
        const sent = await sendIt(t);
        const sendMoves = await prisma.itemStockMovement.findMany({ where: { item_id: fx.itemRm.id, stock_transfer_id: { not: null } }, orderBy: { id: "asc" } });
        const shape = sendMoves.map((move) => `${move.warehouse_id}:${move.movement_type}:${move.qty.toNumber()}`);
        expect(shape).toHaveLength(2);
        expect(shape).toContain(`${fx.source.id}:OUT:6`);
        expect(shape).toContain(`${transit.id}:IN:6`);
        await receive(sent, 6);

        const all = await prisma.itemStockMovement.findMany({ where: { item_id: fx.itemRm.id }, include: { stock_transfer: { select: { slug: true } } } });
        expect(all).toHaveLength(5);
        const opening = all.filter((move) => move.stock_transfer_id === null);
        expect(opening).toHaveLength(1);
        expect(opening[0]).toMatchObject({ warehouse_id: fx.source.id, movement_type: "IN" });
        for (const move of all.filter((row) => row.stock_transfer_id !== null)) expect(move.stock_transfer?.slug).toBe(t.slug);
    });

    test("a return and an approved loss carry the stock_transfer_id and move the stock back or out", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const sent = await sendIt(await ready([{ item: fx.itemRm, qty: 6 }], [6]));
        const received = await receive(sent, 4);
        const line = lineIds(received)[0]!;
        const recorded = await transfers.recordResolution(received.slug, { line_id: line, kind: "RETURN", qty: 1, reason: "Kembali", expected_version: received.version, idempotency_key: key() }, U.receiver);
        const returnRow = await prisma.stockTransferResolution.findFirstOrThrow({ where: { transfer: { slug: recorded.slug }, kind: "RETURN" } });
        const afterReturn = await transfers.confirmReturn(recorded.slug, returnRow.id, act({ expected_version: recorded.version }), U.sender);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 5, reserved: 0 });
        expect(await transitOf(fx.itemRm)).toEqual({ qty: 1, reserved: 0 });

        const lossRecorded = await transfers.recordResolution(afterReturn.slug, { line_id: line, kind: "LOSS", qty: 1, reason: "Hilang", expected_version: afterReturn.version, idempotency_key: key() }, U.receiver);
        const lossRow = await prisma.stockTransferResolution.findFirstOrThrow({ where: { transfer: { slug: lossRecorded.slug }, kind: "LOSS" } });
        const closed = await transfers.approveLoss(lossRecorded.slug, lossRow.id, act({ expected_version: lossRecorded.version }), U.checker);
        expect(closed).toMatchObject({ status: "COMPLETED" });
        expect(await transitOf(fx.itemRm)).toEqual({ qty: 0, reserved: 0 });

        const withoutLink = await prisma.itemStockMovement.count({ where: { item_id: fx.itemRm.id, stock_transfer_id: null } });
        expect(withoutLink).toBe(1);
        expect(await movementCount(fx.itemRm.id)).toBe(1 + 2 + 2 + 2 + 1);
    });
});

describe("AC105: Send posts the prepared quantity and releases the rest (BR52, AB27)", () => {
    test("GOOD 10, Dipesan 8, prepared 5: after Send on hand 5, Dipesan 0, Tersedia 5, transit +5", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await ready([{ item: fx.itemRm, qty: 8 }], [5]);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 8 });

        await sendIt(t);
        const source = await sourceOf(fx.itemRm);
        expect(source).toEqual({ qty: 5, reserved: 0 });
        expect(goodReservationOf(source.qty, source.reserved, true).available.toNumber()).toBe(5);
        expect(await transitOf(fx.itemRm)).toEqual({ qty: 5, reserved: 0 });
        expect(await reservedOfLines(t.slug)).toEqual([0]);
    });

    test("a line prepared at 0 releases its reservation without a movement; the other line posts", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await seedItemStock(fx.itemRm2, "RM", fx.source.id, 10);
        const t = await ready([{ item: fx.itemRm, qty: 8 }, { item: fx.itemRm2, qty: 4 }], [5, 0]);

        await sendIt(t);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 5, reserved: 0 });
        expect(await sourceOf(fx.itemRm2)).toEqual({ qty: 10, reserved: 0 });
        expect(await movementCount(fx.itemRm2.id)).toBe(1);
        expect(await reservedOfLines(t.slug)).toEqual([0, 0]);
    });

    test("prepared 9 against Dipesan 8 is refused with 422 at prepare and at request-send, and nothing changes", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const packing = await transfers.submit((await draft([{ item: fx.itemRm, qty: 8 }])).slug, act(), U.maker);
        const line = lineIds(packing)[0]!;

        const refused = { statusCode: 422, code: "STOCK_TRANSFER_PREPARED_ABOVE_RESERVED", details: [{ path: ["items", 0, "prepared_qty"] }] };
        await expect(transfers.prepare(packing.slug, { items: [{ line_id: line, prepared_qty: 9 }], expected_version: packing.version, idempotency_key: key() }, U.preparer)).rejects.toMatchObject(refused);
        await expect(transfers.requestSend(packing.slug, { items: [{ line_id: line, prepared_qty: 9 }], expected_version: packing.version, idempotency_key: key() }, U.preparer)).rejects.toMatchObject(refused);
        expect(await statusOf(packing.slug)).toBe("PACKING_LIST");
        expect((await prisma.stockTransferItem.findUniqueOrThrow({ where: { id: line } })).prepared_qty.toNumber()).toBe(0);
        expect(await prepare(packing, [8])).toMatchObject({ status: "PREPARED" });
    });

    test("AB27: Send refuses a prepared quantity above the reservation that is left, and posts nothing", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await ready([{ item: fx.itemRm, qty: 8 }], [8]);
        // A reservation lowered by hand below the prepared quantity (the reduction endpoint refuses this, T11).
        await prisma.stockTransferItem.updateMany({ where: { transfer: { slug: t.slug } }, data: { reserved_qty: 6 } });

        await expect(sendIt(t)).rejects.toMatchObject({ statusCode: 422, code: "STOCK_TRANSFER_PREPARED_ABOVE_RESERVED" });
        expect(await statusOf(t.slug)).toBe("READY_TO_SEND");
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 8 });
        expect(await movementCount(fx.itemRm.id)).toBe(1);
    });
});

describe("AC106: Cancel releases the whole reservation and moves no stock (BR52)", () => {
    test("T1 in PACKING_LIST with Dipesan 8: cancelled, Dipesan 0, on hand 10, no movement; a second Cancel releases nothing", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const other = await draft([{ item: fx.itemRm, qty: 2 }]);
        const t = await transfers.submit((await draft([{ item: fx.itemRm, qty: 8 }])).slug, act(), U.maker);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 10 });

        const cancelled = await transfers.cancel(t.slug, act({ reason: "Salah buat" }), U.maker);
        expect(cancelled).toMatchObject({ status: "CANCELLED" });
        expect(cancelled.items?.[0]).toMatchObject({ requested_qty: 8, reserved_qty: 0 });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 2 });
        expect(await movementCount(fx.itemRm.id)).toBe(1);

        await expect(transfers.cancel(t.slug, act({ reason: "Lagi" }), U.maker)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 2 });
        expect(await reservedOfLines(other.slug)).toEqual([2]);
    });

    for (const step of ["DRAFT", "PACKING_LIST", "PREPARED", "PENDING_SEND_APPROVAL", "READY_TO_SEND"] as const) {
        test(`Cancel in ${step} releases the reservation`, async () => {
            await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
            let t = await draft([{ item: fx.itemRm, qty: 8 }]);
            if (step !== "DRAFT") t = await transfers.submit(t.slug, act(), U.maker);
            if (step === "PREPARED" || step === "PENDING_SEND_APPROVAL" || step === "READY_TO_SEND") t = await prepare(t, [5]);
            if (step === "PENDING_SEND_APPROVAL" || step === "READY_TO_SEND") t = await transfers.requestSend(t.slug, act({ expected_version: t.version }), U.preparer);
            if (step === "READY_TO_SEND") t = await transfers.approveSend(t.slug, act({ expected_version: t.version }), U.approver);
            expect(await statusOf(t.slug)).toBe(step);

            await transfers.cancel(t.slug, act({ reason: "Batal" }), U.maker);
            expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 0 });
            expect(await reservedOfLines(t.slug)).toEqual([0]);
            expect(await movementCount(fx.itemRm.id)).toBe(1);
        });
    }

    test("a transfer already sent cannot be cancelled and keeps its stock", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const sent = await sendIt(await ready([{ item: fx.itemRm, qty: 8 }], [5]));
        await expect(transfers.cancel(sent.slug, act({ reason: "Batal" }), U.maker)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 5, reserved: 0 });
    });
});

describe("AC109: a draft with Dipesan 0 cannot be submitted (BR54)", () => {
    // The reduction endpoint is T11. Here the reservation of the draft is set to 0 by hand: lines and balance together.
    async function lowerToZero(t: ResponseStockTransferDTO, item: { id: string }): Promise<void> {
        await prisma.stockTransferItem.updateMany({ where: { transfer: { slug: t.slug } }, data: { reserved_qty: 0 } });
        await prisma.$executeRaw`UPDATE item_stock_balances SET reserved_qty = 0 WHERE item_id = ${item.id} AND warehouse_id = ${fx.source.id}`;
    }

    test("Submit answers 409 STOCK_TRANSFER_NOTHING_RESERVED; Edit and Cancel of that draft succeed", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await draft([{ item: fx.itemRm, qty: 3 }]);
        await lowerToZero(t, fx.itemRm);

        await expect(transfers.submit(t.slug, act({ expected_version: t.version }), U.maker)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_NOTHING_RESERVED" });
        expect(await statusOf(t.slug)).toBe("DRAFT");

        // ARC decision 1: an unchanged line keeps its Dipesan 0, so the edit changes the request to book stock again.
        const edited = await transfers.edit(t.slug, { ...draftBody([{ item: fx.itemRm, qty: 4 }]), expected_version: t.version }, U.maker);
        expect(edited.items?.[0]).toMatchObject({ reserved_qty: 4 });
        await lowerToZero(edited, fx.itemRm);
        const cancelled = await transfers.cancel(edited.slug, act({ reason: "Batal", expected_version: edited.version }), U.maker);
        expect(cancelled).toMatchObject({ status: "CANCELLED" });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 0 });
    });

    test("one line with Dipesan above 0 is enough to submit", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await seedItemStock(fx.itemRm2, "RM", fx.source.id, 10);
        const t = await draft([{ item: fx.itemRm, qty: 3 }, { item: fx.itemRm2, qty: 2 }]);
        await prisma.stockTransferItem.updateMany({ where: { transfer: { slug: t.slug }, item_id: fx.itemRm.id }, data: { reserved_qty: 0 } });
        expect(await transfers.submit(t.slug, act({ expected_version: t.version }), U.maker)).toMatchObject({ status: "PACKING_LIST" });
    });

    test("an ITEM document of one type goes to a Warehouse of another type (BR12): Submit accepts it", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await prisma.warehouseSupply.create({ data: { warehouse_id: fx.fgWarehouses.destination.id, supplier_warehouse_id: fx.source.id } });
        const t = await transfers.create({ ...draftBody([{ item: fx.itemRm, qty: 2 }]), destination_warehouse_slug: fx.fgWarehouses.destination.slug }, U.maker);
        expect(await transfers.submit(t.slug, act({ expected_version: t.version }), U.maker)).toMatchObject({ status: "PACKING_LIST" });
    });
});

describe("F3 (S11): a replay returns the stored response and has no second effect", () => {
    test("a Send replay returns the stored response, posts nothing twice, and the same key with another payload is 409", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await ready([{ item: fx.itemRm, qty: 8 }], [5]);
        const k = key();
        const first = await transfers.send(t.slug, { idempotency_key: k }, U.sender);
        const moves = await movementCount(fx.itemRm.id);

        const again = await transfers.send(t.slug, { idempotency_key: k }, U.sender);
        expect(again).toMatchObject({ replayed: true, status: "IN_TRANSIT", version: first.version });
        expect(await movementCount(fx.itemRm.id)).toBe(moves);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 5, reserved: 0 });
        expect(await transitOf(fx.itemRm)).toEqual({ qty: 5, reserved: 0 });
        expect(await prisma.stockTransferEvent.count({ where: { transfer: { slug: t.slug }, action: "SEND" } })).toBe(1);

        await expect(rawTransfers.send(t.slug, { idempotency_key: k, expected_version: t.version + 7 }, U.sender)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("a Cancel replay returns the stored response, releases nothing twice, and the same key with another reason is 409", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const other = await draft([{ item: fx.itemRm, qty: 2 }]);
        const t = await transfers.submit((await draft([{ item: fx.itemRm, qty: 8 }])).slug, act(), U.maker);
        const k = key();
        const first = await transfers.cancel(t.slug, { idempotency_key: k, reason: "Salah" }, U.maker);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 2 });

        const again = await transfers.cancel(t.slug, { idempotency_key: k, reason: "Salah" }, U.maker);
        expect(again).toMatchObject({ replayed: true, status: "CANCELLED", version: first.version });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 2 });
        expect(await reservedOfLines(other.slug)).toEqual([2]);
        expect(await prisma.stockTransferEvent.count({ where: { transfer: { slug: t.slug }, action: "CANCEL" } })).toBe(1);

        await expect(transfers.cancel(t.slug, { idempotency_key: k, reason: "Lain" }, U.maker)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });
});

describe("T08: parallel identical calls give one effect, and the key is scoped per actor", () => {
    test("two parallel Sends with one key post once and both answer the same document", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await ready([{ item: fx.itemRm, qty: 8 }], [5]);
        const input = { idempotency_key: key(), expected_version: t.version };

        const results = await Promise.all([rawTransfers.send(t.slug, input, U.sender), rawTransfers.send(t.slug, input, U.sender)]);
        expect(results.map((result) => result.status)).toEqual(["IN_TRANSIT", "IN_TRANSIT"]);
        expect(results.filter((result) => result.replayed === true)).toHaveLength(1);
        expect(await movementCount(fx.itemRm.id)).toBe(3);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 5, reserved: 0 });
        expect(await transitOf(fx.itemRm)).toEqual({ qty: 5, reserved: 0 });
    });

    test("two parallel Cancels with one key release once", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const other = await draft([{ item: fx.itemRm, qty: 2 }]);
        const t = await draft([{ item: fx.itemRm, qty: 8 }]);
        const input = { idempotency_key: key(), expected_version: t.version, reason: "Batal" };

        const results = await Promise.all([rawTransfers.cancel(t.slug, input, U.maker), rawTransfers.cancel(t.slug, input, U.maker)]);
        expect(results.filter((result) => result.replayed === true)).toHaveLength(1);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 2 });
        expect(await reservedOfLines(other.slug)).toEqual([2]);
    });

    test("the Send key is scoped per actor: another actor with the same key is no replay", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await ready([{ item: fx.itemRm, qty: 8 }], [5]);
        const input = { idempotency_key: key(), expected_version: t.version };
        await rawTransfers.send(t.slug, input, U.sender);

        await expect(rawTransfers.send(t.slug, input, U.approver)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        expect(await movementCount(fx.itemRm.id)).toBe(3);
    });
});

describe("A30: a LEGACY document keeps its path", () => {
    test("Submit and Cancel of a LEGACY draft use no item reservation and need no Dipesan", async () => {
        const legacy = await prisma.stockTransfer.create({
            data: {
                slug: `trf-t-legacy-${Date.now()}`, document_number: `TRF-T-LEGACY-${Date.now()}`, entity_type: "RM", stock_domain: "LEGACY", status: "DRAFT",
                source_warehouse_id: fx.source.id, destination_warehouse_id: fx.destination.id, created_by_id: U.maker.id, created_by: U.maker.email,
            },
        });
        const oldCatalog = await seedLegacyCatalog(`${Date.now().toString(36)}`);
        await prisma.stockTransferItem.create({ data: { transfer_id: legacy.id, stock_domain: "LEGACY", rm_id: oldCatalog.rm.id, stock_condition: "GOOD", requested_qty: 5 } });
        const spy = spyOn(ledger, "changeItemStockReservations");
        spy.mockClear();
        try {
            const submitted = await transfers.submit(legacy.slug, act(), U.maker);
            expect(submitted).toMatchObject({ status: "PACKING_LIST" });
            const cancelled = await transfers.cancel(legacy.slug, act({ reason: "Batal", expected_version: submitted.version }), U.maker);
            expect(cancelled).toMatchObject({ status: "CANCELLED" });
            expect(spy).not.toHaveBeenCalled();
        } finally {
            spy.mockRestore();
            await cleanupLegacyTransferCatalog();
        }
    });
});
