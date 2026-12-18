import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as ledger from "../../../lib/item-stock-ledger.js";
import { transfers, rawTransfers } from "../../fixtures/transfer-api.js";
import { goodReservationOf } from "../../../modules/application/warehouse/stock/stock-read.shared.js";
import type { RequestStockTransferDTO, ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { actorOf, cleanupTransferFixtures, itemBalance, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { cleanupLegacyTransferCatalog, newLegacyTransfer, seedLegacyCatalog } from "../../fixtures/legacy-rows.js";

// S7c1 reservation reduction (docs/modules/warehouse/transfer/api.md → S7c1: POST /:slug/reservation-reductions;
// item-stock README BR54, AC108, AC109). It lowers `reserved_qty` of ITEM lines before Send, with a reason.

const U = {
    maker: actorOf("bbbbbbbb-0000-0000-0000-0000000011a1", "t11-maker@test.local"),
    preparer: actorOf("bbbbbbbb-0000-0000-0000-0000000011a2", "t11-preparer@test.local"),
    approver: actorOf("bbbbbbbb-0000-0000-0000-0000000011a3", "t11-approver@test.local"),
    sender: actorOf("bbbbbbbb-0000-0000-0000-0000000011a4", "t11-sender@test.local"),
};

let fx: TransferFixture;
beforeEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); fx = await seedTransferFixture(); await ensureSystemWarehouse(); });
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
const lineOfItem = (detail: ResponseStockTransferDTO, item: { id: string }) => {
    const line = (detail.items ?? []).find((entry) => entry.item?.id === item.id);
    if (!line) throw new Error("line missing");
    return line.id;
};
// Lines of one document share a created_at, so their order is not the request order (L293): map the quantity by item, not by position.
const prepareQty = (t: ResponseStockTransferDTO, quantities: number[], lines: Line[] = []) =>
    transfers.prepare(t.slug, {
        items: (t.items ?? []).map((line) => ({ line_id: line.id, prepared_qty: quantities[Math.max(0, lines.findIndex((entry) => entry.item.id === line.item?.id))] ?? 0 })),
        expected_version: t.version, idempotency_key: key(),
    }, U.preparer);
/** A document in PREPARED: submitted, then prepared with the given quantities (one quantity per requested line). */
async function prepared(lines: Line[], quantities: number[]): Promise<ResponseStockTransferDTO> {
    const packing = await transfers.submit((await draft(lines)).slug, act(), U.maker);
    return prepareQty(packing, quantities, lines);
}
const reduce = (t: ResponseStockTransferDTO, lines: Array<{ line_id: string; reserved_qty: number }>, over: { reason?: string; idempotency_key?: string; expected_version?: number } = {}) =>
    rawTransfers.reduceReservation(t.slug, {
        lines, reason: over.reason ?? "Stok rusak sebagian", expected_version: over.expected_version ?? t.version, idempotency_key: over.idempotency_key ?? key(),
    }, U.maker);
const sourceOf = (item: { id: string }) => itemBalance(item.id, fx.source.id);
const movementCount = (itemId: string) => prisma.itemStockMovement.count({ where: { item_id: itemId } });
const statusOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug } })).status;
const versionOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug } })).version;
const lineState = async (slug: string) =>
    (await prisma.stockTransferItem.findMany({ where: { transfer: { slug } }, orderBy: [{ created_at: "asc" }, { id: "asc" }] }))
        .map((line) => ({ requested: line.requested_qty.toNumber(), reserved: line.reserved_qty.toNumber(), prepared: line.prepared_qty.toNumber() }));
const reductionEvents = (slug: string) => prisma.stockTransferEvent.findMany({ where: { transfer: { slug }, action: "RESERVATION_REDUCED" } });

describe("AC108: lowering the reservation of a line (BR54)", () => {
    test("PREPARED, Dipesan 8, prepared 5: lowered to 6 with a reason; Tersedia rises by 2; requested and prepared stay", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await prepared([{ item: fx.itemRm, qty: 8 }], [5]);
        const before = await sourceOf(fx.itemRm);
        expect(before).toEqual({ qty: 10, reserved: 8 });
        const movements = await movementCount(fx.itemRm.id);

        const done = await reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }], { reason: "Barang rusak" });

        expect(done).toMatchObject({ status: "PREPARED", version: t.version + 1 });
        expect(done.items?.[0]).toMatchObject({ requested_qty: 8, reserved_qty: 6, prepared_qty: 5 });
        const after = await sourceOf(fx.itemRm);
        expect(after).toEqual({ qty: 10, reserved: 6 });
        expect(goodReservationOf(after.qty, after.reserved, true).available.toNumber() - goodReservationOf(before.qty, before.reserved, true).available.toNumber()).toBe(2);
        expect(await lineState(t.slug)).toEqual([{ requested: 8, reserved: 6, prepared: 5 }]);
        // The release is a reservation-only entry: no movement.
        expect(await movementCount(fx.itemRm.id)).toBe(movements);
    });

    test("the event holds the actor, the reason, and details with the old and new values; the detail shows it in the history", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await prepared([{ item: fx.itemRm, qty: 8 }], [5]);
        const line = lineIds(t)[0]!;

        const done = await reduce(t, [{ line_id: line, reserved_qty: 6 }], { reason: "Barang rusak" });

        const events = await reductionEvents(t.slug);
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({
            reason: "Barang rusak", actor_email: U.maker.email, status_before: "PREPARED", status_after: "PREPARED",
            details: [{ line_id: line, item_id: fx.itemRm.id, reserved_before: 8, reserved_after: 6 }],
        });
        const entry = done.timeline?.find((row) => row.action === "RESERVATION_REDUCED");
        expect(entry).toMatchObject({ reason: "Barang rusak", details: [{ line_id: line, item_id: fx.itemRm.id, reserved_before: 8, reserved_after: 6 }] });
    });

    test("every other event of the document writes details null", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await prepared([{ item: fx.itemRm, qty: 8 }], [5]);
        await reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }]);

        const others = await prisma.stockTransferEvent.findMany({ where: { transfer: { slug: t.slug }, action: { not: "RESERVATION_REDUCED" } } });
        expect(others.map((event) => event.action).sort()).toEqual(["CREATE", "PREPARE", "SUBMIT"]);
        for (const event of others) expect(event.details).toBeNull();
    });

    test("lowered to 4, below the prepared 5: 422 STOCK_TRANSFER_RESERVATION_BELOW_PREPARED and nothing changes", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await prepared([{ item: fx.itemRm, qty: 8 }], [5]);

        await expect(reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 4 }])).rejects.toMatchObject({ statusCode: 422, code: "STOCK_TRANSFER_RESERVATION_BELOW_PREPARED" });
        expect(await lineState(t.slug)).toEqual([{ requested: 8, reserved: 8, prepared: 5 }]);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 8 });
        expect(await versionOf(t.slug)).toBe(t.version);
        expect(await reductionEvents(t.slug)).toHaveLength(0);
    });

    test("without a reason (empty or blank): 422 and nothing changes", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await prepared([{ item: fx.itemRm, qty: 8 }], [5]);
        for (const reason of ["", "   "]) {
            await expect(reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }], { reason })).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        }
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 8 });
        expect(await reductionEvents(t.slug)).toHaveLength(0);
    });

    test("a target equal to or above the current reservation is not a reduction: 422 VALIDATION_ERROR", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await prepared([{ item: fx.itemRm, qty: 8 }], [5]);
        for (const target of [8, 9]) {
            await expect(reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: target }])).rejects.toMatchObject({
                statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["lines", 0, "reserved_qty"] }],
            });
        }
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 8 });
    });

    test("the lowest allowed target is the prepared quantity", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await prepared([{ item: fx.itemRm, qty: 8 }], [5]);
        const done = await reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 5 }]);
        expect(done.items?.[0]).toMatchObject({ reserved_qty: 5, prepared_qty: 5 });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 5 });
    });

    test("an FG line takes a whole number only (A2)", async () => {
        await seedItemStock(fx.itemFg, "FG", fx.source.id, 10);
        const created = await transfers.create({
            entity_type: "FG", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
            items: [{ item_id: fx.itemFg.id, qty: 8 }], idempotency_key: key(),
        }, U.maker);
        await expect(reduce(created, [{ line_id: lineIds(created)[0]!, reserved_qty: 5.5 }])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
        const done = await reduce(created, [{ line_id: lineIds(created)[0]!, reserved_qty: 5 }]);
        expect(done.items?.[0]).toMatchObject({ reserved_qty: 5 });
    });

    test("two lines in one request lower together; one refused line refuses both", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await seedItemStock(fx.itemRm2, "RM", fx.source.id, 10);
        const t = await prepared([{ item: fx.itemRm, qty: 8 }, { item: fx.itemRm2, qty: 6 }], [5, 2]);
        const first = lineOfItem(t, fx.itemRm);
        const second = lineOfItem(t, fx.itemRm2);

        await expect(reduce(t, [{ line_id: first, reserved_qty: 6 }, { line_id: second, reserved_qty: 1 }])).rejects.toMatchObject({ code: "STOCK_TRANSFER_RESERVATION_BELOW_PREPARED" });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 8 });
        expect(await sourceOf(fx.itemRm2)).toEqual({ qty: 10, reserved: 6 });

        const done = await reduce(t, [{ line_id: first, reserved_qty: 6 }, { line_id: second, reserved_qty: 3 }]);
        expect(done.version).toBe(t.version + 1);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 6 });
        expect(await sourceOf(fx.itemRm2)).toEqual({ qty: 10, reserved: 3 });
        const events = await reductionEvents(t.slug);
        expect(events).toHaveLength(1);
        const details = events[0]?.details as Array<{ line_id: string; reserved_before: number; reserved_after: number }>;
        expect(details.map((entry) => [entry.line_id, entry.reserved_before, entry.reserved_after]).sort()).toEqual([[first, 8, 6], [second, 6, 3]].sort());
    });

    test("it lowers only the reservation of this document; another document of the same item keeps its own", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const other = await draft([{ item: fx.itemRm, qty: 2 }]);
        const t = await prepared([{ item: fx.itemRm, qty: 8 }], [5]);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 10 });

        await reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }]);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 8 });
        expect(await lineState(other.slug)).toEqual([{ requested: 2, reserved: 2, prepared: 0 }]);
    });

    test("the release goes through the ledger once, as a reservation-only entry", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await prepared([{ item: fx.itemRm, qty: 8 }], [5]);
        const spy = spyOn(ledger, "changeItemStockReservations");
        spy.mockClear();
        try {
            await reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }]);
            expect(spy).toHaveBeenCalledTimes(1);
            expect(spy.mock.calls[0]?.[1]).toMatchObject([{ item_id: fx.itemRm.id, warehouse_id: fx.source.id, stock_condition: "GOOD" }]);
            expect(Number(spy.mock.calls[0]?.[1][0]?.reserve_delta)).toBe(-2);
        } finally {
            spy.mockRestore();
        }
    });
});

describe("AC109: lowering a draft to 0 (BR54)", () => {
    test("draft with Dipesan 3 and prepared 0 lowered to 0: Dipesan 0, Submit refused, Edit and Cancel allowed", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await draft([{ item: fx.itemRm, qty: 3 }]);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 3 });

        const lowered = await reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 0 }]);
        expect(lowered).toMatchObject({ status: "DRAFT" });
        expect(lowered.items?.[0]).toMatchObject({ requested_qty: 3, reserved_qty: 0, prepared_qty: 0 });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 0 });

        await expect(transfers.submit(t.slug, act({ expected_version: lowered.version }), U.maker)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_NOTHING_RESERVED" });
        // ARC decision 1: an unchanged line keeps its Dipesan 0 (and Submit stays refused) ...
        const unchanged = await transfers.edit(t.slug, { ...draftBody([{ item: fx.itemRm, qty: 3 }]), expected_version: lowered.version }, U.maker);
        expect(unchanged.items?.[0]).toMatchObject({ requested_qty: 3, reserved_qty: 0 });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 0 });
        // ... so an edit that changes the request books stock again.
        const edited = await transfers.edit(t.slug, { ...draftBody([{ item: fx.itemRm, qty: 4 }]), expected_version: unchanged.version }, U.maker);
        expect(edited.items?.[0]).toMatchObject({ reserved_qty: 4 });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 4 });

        const again = await reduce(edited, [{ line_id: lineIds(edited)[0]!, reserved_qty: 0 }]);
        const cancelled = await transfers.cancel(t.slug, act({ expected_version: again.version, reason: "Batal" }), U.maker);
        expect(cancelled).toMatchObject({ status: "CANCELLED" });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 0 });
    });

    test("a line already at 0 cannot be lowered further", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await draft([{ item: fx.itemRm, qty: 3 }]);
        const lowered = await reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 0 }]);
        await expect(reduce(lowered, [{ line_id: lineIds(t)[0]!, reserved_qty: 0 }])).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
    });
});

describe("status, domain, version, and line guards", () => {
    test("every status before Send accepts a reduction", async () => {
        for (const step of ["DRAFT", "PACKING_LIST", "PREPARED", "PENDING_SEND_APPROVAL", "READY_TO_SEND"] as const) {
            await cleanupTransferFixtures();
            await resetTransferPolicy();
            fx = await seedTransferFixture();
            await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
            let t = await draft([{ item: fx.itemRm, qty: 8 }]);
            if (step !== "DRAFT") t = await transfers.submit(t.slug, act(), U.maker);
            if (step === "PREPARED" || step === "PENDING_SEND_APPROVAL" || step === "READY_TO_SEND") t = await prepareQty(t, [5]);
            if (step === "PENDING_SEND_APPROVAL" || step === "READY_TO_SEND") t = await transfers.requestSend(t.slug, act({ expected_version: t.version }), U.preparer);
            if (step === "READY_TO_SEND") t = await transfers.approveSend(t.slug, act({ expected_version: t.version }), U.approver);
            expect(await statusOf(t.slug)).toBe(step);

            const done = await reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }]);
            expect(done).toMatchObject({ status: step });
            expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 6 });
        }
    });

    test("after Send: 409 STOCK_TRANSFER_STATE_INVALID, and the stock stays", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await prepared([{ item: fx.itemRm, qty: 8 }], [5]);
        const pending = await transfers.requestSend(t.slug, act({ expected_version: t.version }), U.preparer);
        const ready = await transfers.approveSend(pending.slug, act({ expected_version: pending.version }), U.approver);
        const sent = await transfers.send(ready.slug, act({ expected_version: ready.version }), U.sender);

        await expect(reduce(sent, [{ line_id: lineIds(sent)[0]!, reserved_qty: 0 }])).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 5, reserved: 0 });
    });

    test("a cancelled document: 409 STOCK_TRANSFER_STATE_INVALID", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await draft([{ item: fx.itemRm, qty: 8 }]);
        const cancelled = await transfers.cancel(t.slug, act({ reason: "Batal" }), U.maker);
        await expect(reduce(cancelled, [{ line_id: lineIds(t)[0]!, reserved_qty: 0 }])).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
    });

    test("a LEGACY document: 409 STOCK_TRANSFER_DOMAIN_INVALID (A30)", async () => {
        // The reduce guard of a LEGACY header (A30) is still in the service, so the test needs one frozen RM row (BR14 helper).
        const catalog = await seedLegacyCatalog(Date.now().toString(36));
        const spy = spyOn(ledger, "changeItemStockReservations");
        spy.mockClear();
        try {
            const legacy = await newLegacyTransfer({ entity_type: "RM", source: fx.source, destination: fx.destination, lines: [{ item_id: catalog.rm.id, qty: 5 }], actor: U.maker });
            const line = await prisma.stockTransferItem.findFirstOrThrow({ where: { transfer_id: legacy.id } });
            const version = await versionOf(legacy.slug);
            await expect(rawTransfers.reduceReservation(legacy.slug, { lines: [{ line_id: line.id, reserved_qty: 0 }], reason: "Uji", expected_version: version, idempotency_key: key() }, U.maker))
                .rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_DOMAIN_INVALID" });
            expect(spy).not.toHaveBeenCalled();
        } finally {
            spy.mockRestore();
            await cleanupLegacyTransferCatalog();
        }
    });

    test("a stale version: 409 STALE_VERSION, and nothing changes", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await prepared([{ item: fx.itemRm, qty: 8 }], [5]);
        await expect(reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }], { expected_version: t.version + 3 })).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 8 });
    });

    test("a line id of another transfer is refused and lowers nothing there (IDOR on line_id)", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await seedItemStock(fx.itemRm2, "RM", fx.source.id, 10);
        const mine = await draft([{ item: fx.itemRm, qty: 8 }]);
        const theirs = await draft([{ item: fx.itemRm2, qty: 6 }]);

        await expect(reduce(mine, [{ line_id: lineIds(theirs)[0]!, reserved_qty: 1 }])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        expect(await lineState(theirs.slug)).toEqual([{ requested: 6, reserved: 6, prepared: 0 }]);
        expect(await sourceOf(fx.itemRm2)).toEqual({ qty: 10, reserved: 6 });
    });
});

describe("S11: a replay returns the stored response and lowers nothing twice (F3)", () => {
    test("the same key and payload: replayed true, one event, the reservation lowered once", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await prepared([{ item: fx.itemRm, qty: 8 }], [5]);
        const k = key();
        const first = await reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }], { idempotency_key: k });

        const again = await reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }], { idempotency_key: k });
        expect(again).toMatchObject({ replayed: true, version: first.version, status: "PREPARED" });
        expect(again.items?.[0]).toMatchObject({ reserved_qty: 6 });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 6 });
        expect(await reductionEvents(t.slug)).toHaveLength(1);
        expect(await versionOf(t.slug)).toBe(t.version + 1);
    });

    test("the same key with another payload (target or reason): 409 IDEMPOTENCY_CONFLICT", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await prepared([{ item: fx.itemRm, qty: 8 }], [5]);
        const k = key();
        await reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }], { idempotency_key: k });

        await expect(reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 5 }], { idempotency_key: k })).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        await expect(reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }], { idempotency_key: k, reason: "Lain" })).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 6 });
    });

    test("the replay answers even after a later state change (L232)", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await draft([{ item: fx.itemRm, qty: 8 }]);
        const k = key();
        const first = await reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }], { idempotency_key: k });
        await transfers.cancel(t.slug, act({ expected_version: first.version, reason: "Batal" }), U.maker);

        const again = await reduce(t, [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }], { idempotency_key: k });
        expect(again).toMatchObject({ replayed: true, status: "DRAFT" });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 0 });
    });

    test("two parallel identical calls lower once; the key is scoped per actor", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await prepared([{ item: fx.itemRm, qty: 8 }], [5]);
        const input = { lines: [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }], reason: "Rusak", expected_version: t.version, idempotency_key: key() };

        const results = await Promise.all([rawTransfers.reduceReservation(t.slug, input, U.maker), rawTransfers.reduceReservation(t.slug, input, U.maker)]);
        expect(results.filter((result) => result.replayed === true)).toHaveLength(1);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 6 });
        expect(await reductionEvents(t.slug)).toHaveLength(1);

        // Another actor with the same key is no replay: the version has moved, so it is stale.
        await expect(rawTransfers.reduceReservation(t.slug, input, U.approver)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
    });
});

// T14 F2: the shared schema refuses a repeated line_id at the route; the service refuses it too, so no caller can lower one line twice.
describe("T14 F2: a repeated line_id in one reduction", () => {
    test("422 VALIDATION_ERROR at the repeated position; the line and the balance stay", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await draft([{ item: fx.itemRm, qty: 8 }]);
        const lineId = lineIds(t)[0]!;

        await expect(reduce(t, [{ line_id: lineId, reserved_qty: 5 }, { line_id: lineId, reserved_qty: 6 }])).rejects.toMatchObject({
            statusCode: 422,
            code: "VALIDATION_ERROR",
            details: [{ path: ["lines", 1, "line_id"] }],
        });

        expect(await lineState(t.slug)).toEqual([{ requested: 8, reserved: 8, prepared: 0 }]);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 8 });
        expect(await reductionEvents(t.slug)).toHaveLength(0);
    });
});

// T14 F5: a key with on-hand 3 and Dipesan 10 (S7c2 can leave it; here a direct balance update builds it) still lets a document
// release its own reservation. No S7c1 posting can create this state.
describe("T14 F5: Cancel and a reduction work on a key in shortage", () => {
    async function shortageOf(): Promise<{ a: ResponseStockTransferDTO; b: ResponseStockTransferDTO }> {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const a = await draft([{ item: fx.itemRm, qty: 6 }]);
        const b = await draft([{ item: fx.itemRm, qty: 4 }]);
        await prisma.itemStockBalance.updateMany({ where: { item_id: fx.itemRm.id, warehouse_id: fx.source.id, stock_condition: "GOOD" }, data: { qty: 3 } });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 3, reserved: 10 });
        return { a, b };
    }

    test("Cancel of one document releases its reservation while the key stays short", async () => {
        const { a } = await shortageOf();

        const cancelled = await transfers.cancel(a.slug, { reason: "Batal", idempotency_key: key() }, U.maker);

        expect(cancelled.status).toBe("CANCELLED");
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 3, reserved: 4 });
    });

    test("a reduction that still leaves the key short passes; a reduction down to the on-hand passes too", async () => {
        const { b } = await shortageOf();

        const lowered = await reduce(b, [{ line_id: lineIds(b)[0]!, reserved_qty: 3 }]);

        expect(lowered.items![0]).toMatchObject({ requested_qty: 4, reserved_qty: 3 });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 3, reserved: 9 });
    });
});
