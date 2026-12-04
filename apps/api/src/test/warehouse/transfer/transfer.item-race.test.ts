import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { trashItem } from "../../../modules/application/item/shared/item-trash.shared.js";
import { adjust } from "../../../modules/application/warehouse/item-stock/stock/stock.service.js";
import type { RequestStockTransferDTO, ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { ResponseStockTransferSchema } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { rawTransfers, transfers } from "../../fixtures/transfer-api.js";
import { TRF_PREFIX, actorOf, cleanupTransferFixtures, itemBalance, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";

// S7c1 item transfer races (docs/modules/warehouse/transfer/flow.md → S7c1: lock order; item-stock README BR50, BR52, BR54,
// AC103, AB9, AB28). Every race ends with 0 <= reserved_qty <= qty on each balance key, and with one effect.
// Already covered, not repeated here: parallel creates against Tersedia 10, parallel edits (one wins), parallel identical Send,
// Cancel, and reduction with one key, and the per-actor keys (transfer.item-draft, transfer.item-lifecycle, transfer.reduction).
// RED of this file comes from a mutation of the locks (plan T13, N5); the report of the task records each one.

const U = {
    maker: actorOf("bbbbbbbb-0000-0000-0000-0000000013a1", "t13-maker@test.local"),
    preparer: actorOf("bbbbbbbb-0000-0000-0000-0000000013a2", "t13-preparer@test.local"),
    approver: actorOf("bbbbbbbb-0000-0000-0000-0000000013a3", "t13-approver@test.local"),
    sender: actorOf("bbbbbbbb-0000-0000-0000-0000000013a4", "t13-sender@test.local"),
};
const ADJUSTER = { id: U.maker.id, email: U.maker.email };

let fx: TransferFixture;
let transit: { id: string };
beforeEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); fx = await seedTransferFixture(); transit = await ensureSystemWarehouse(); });
afterEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); });

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
const settle = <T,>(promise: Promise<T>): Promise<Settled<T>> => promise.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
const wins = <T,>(results: Array<Settled<T>>): T[] => results.flatMap((result) => (result.ok ? [result.value] : []));
const refusals = (results: Array<Settled<unknown>>): unknown[] => results.flatMap((result) => (result.ok ? [] : [result.error]));

const key = () => crypto.randomUUID();
const act = (over: { expected_version?: number; reason?: string } = {}) => ({ idempotency_key: key(), ...over });
type Line = { item: { id: string }; qty: number };
const draftBody = (lines: Line[], over: Partial<RequestStockTransferDTO> = {}): RequestStockTransferDTO => ({
    entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
    items: lines.map((line) => ({ item_id: line.item.id, qty: line.qty })), idempotency_key: key(), ...over,
});
const draft = (lines: Line[]) => transfers.create(draftBody(lines), U.maker);
const lineIds = (detail: ResponseStockTransferDTO) => (detail.items ?? []).map((item) => item.id);
/** A document in READY_TO_SEND with one line: submitted, prepared, and approved for Send (the switch is on). */
async function ready(lines: Line[], prepared: number): Promise<ResponseStockTransferDTO> {
    const packing = await transfers.submit((await draft(lines)).slug, act(), U.maker);
    const done = await transfers.prepare(packing.slug, { items: lineIds(packing).map((line_id) => ({ line_id, prepared_qty: prepared })), idempotency_key: key() }, U.preparer);
    const pending = await transfers.requestSend(done.slug, { items: lineIds(done).map((line_id) => ({ line_id, prepared_qty: prepared })), idempotency_key: key() }, U.preparer);
    return transfers.approveSend(pending.slug, act({ expected_version: pending.version }), U.approver);
}

const sourceOf = (item: { id: string }) => itemBalance(item.id, fx.source.id);
const transitOf = (item: { id: string }) => itemBalance(item.id, transit.id);
const movementCount = (itemId: string) => prisma.itemStockMovement.count({ where: { item_id: itemId } });
const statusOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug } })).status;
const eventsOf = (slug: string, action: string) => prisma.stockTransferEvent.findMany({ where: { transfer: { slug }, action } });
const reservedOfLines = async (slug: string) => (await prisma.stockTransferItem.findMany({ where: { transfer: { slug } } })).map((line) => line.reserved_qty.toNumber());
/** Dipesan as the lines of all documents of this source hold it: the balance must equal it after every race. */
const bookedByLines = async (item: { id: string }): Promise<number> => {
    const sum = await prisma.stockTransferItem.aggregate({ where: { item_id: item.id, transfer: { source_warehouse_id: fx.source.id } }, _sum: { reserved_qty: true } });
    return Number(sum._sum.reserved_qty ?? 0);
};
/** F4: after each race, no balance key of this suite is below 0 or above its quantity. */
async function expectBalanceBounds(): Promise<void> {
    const [row] = await prisma.$queryRaw<Array<{ broken: number; rows: number }>>`
        SELECT COUNT(*) FILTER (WHERE b.reserved_qty < 0 OR b.reserved_qty > b.qty)::int AS broken, COUNT(*)::int AS rows
        FROM item_stock_balances b JOIN items i ON i.id = b.item_id WHERE i.sku LIKE ${`${TRF_PREFIX}%`}`;
    expect(row?.rows).toBeGreaterThan(0);
    expect(row?.broken).toBe(0);
}
/** The wire form of a response without the replay marker: what the event row stores. */
const wire = (response: ResponseStockTransferDTO): unknown => {
    const { replayed: _replayed, ...rest } = response;
    return JSON.parse(JSON.stringify(rest));
};

// Held locks (backend-testing → integrity.md, Pattern B). A held lock makes both calls wait in the database, so the race is
// not left to timing. Each helper returns after both calls wait on a lock, and releases them together.
const holdBalance = (itemId: string, warehouseId: string) =>
    holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM item_stock_balances WHERE item_id = ${itemId} AND warehouse_id = ${warehouseId} AND stock_condition = 'GOOD'::"StockCondition" FOR UPDATE`; });
const holdTransferRow = (slug: string) =>
    holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM stock_transfers WHERE slug = ${slug} FOR UPDATE`; });

/** Starts `first`, waits until it waits on the held lock, starts `second`, waits for both, then releases. */
async function raceUnderLock<A, B>(holder: { release: () => Promise<void> }, first: () => Promise<A>, second: () => Promise<B>): Promise<[Settled<A>, Settled<B>]> {
    const a = settle(first());
    await waitForLockWaiters(1);
    const b = settle(second());
    await waitForLockWaiters(2);
    await holder.release();
    return [await a, await b];
}
/** Two calls started together under a held lock on the balance: both wait, then run one after the other. */
async function bothUnderBalanceLock<T>(item: { id: string }, call: () => Promise<T>): Promise<Array<Settled<T>>> {
    const holder = await holdBalance(item.id, fx.source.id);
    const [a, b] = await raceUnderLock(holder, call, call);
    return [a, b];
}

describe("AC103, AB9: two drafts of 6 against Tersedia 10 (BR50)", () => {
    test("exactly one draft is created; Dipesan is 6; the other answers 400 STOCK_INSUFFICIENT", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);

        const results = await Promise.all([draft([{ item: fx.itemRm, qty: 6 }]), draft([{ item: fx.itemRm, qty: 6 }])].map(settle));

        expect(wins(results)).toHaveLength(1);
        expect(refusals(results)).toHaveLength(1);
        expect(refusals(results)[0]).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 6 });
        expect(await bookedByLines(fx.itemRm)).toBe(6);
        expect(await prisma.stockTransfer.count({ where: { source_warehouse_id: fx.source.id } })).toBe(1);
        await expectBalanceBounds();
    });

    test("the same race held on the balance row: both creates wait, and one still wins (AB9)", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const holder = await holdBalance(fx.itemRm.id, fx.source.id);

        const [a, b] = await raceUnderLock(holder, () => draft([{ item: fx.itemRm, qty: 6 }]), () => draft([{ item: fx.itemRm, qty: 6 }]));

        expect(wins([a, b])).toHaveLength(1);
        expect(refusals([a, b])[0]).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 6 });
        expect(await bookedByLines(fx.itemRm)).toBe(6);
        await expectBalanceBounds();
    });
});

describe("F4: Send, Cancel, and reduction race on one transfer", () => {
    test("two parallel Sends of one transfer with different keys post once; the other answers 409", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await ready([{ item: fx.itemRm, qty: 8 }], 5);
        const movements = await movementCount(fx.itemRm.id);
        const send = () => rawTransfers.send(t.slug, { idempotency_key: key(), expected_version: t.version }, U.sender);

        const results = await bothUnderBalanceLock(fx.itemRm, send);

        expect(wins(results)).toHaveLength(1);
        expect(wins(results)[0]).toMatchObject({ status: "IN_TRANSIT" });
        expect(refusals(results)[0]).toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        // One Send posts two movements (source OUT, transit IN) and moves the prepared quantity once.
        expect(await movementCount(fx.itemRm.id)).toBe(movements + 2);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 5, reserved: 0 });
        expect(await transitOf(fx.itemRm)).toEqual({ qty: 5, reserved: 0 });
        expect(await eventsOf(t.slug, "SEND")).toHaveLength(1);
        await expectBalanceBounds();
    });

    test.each([["Send first", true], ["Cancel first", false]] as const)("Cancel against Send under a held transfer-row lock gives one winner (%s)", async (_name, sendFirst) => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const other = await draft([{ item: fx.itemRm, qty: 2 }]);
        const t = await ready([{ item: fx.itemRm, qty: 8 }], 5);
        const send = () => rawTransfers.send(t.slug, { idempotency_key: key(), expected_version: t.version }, U.sender);
        const cancel = () => rawTransfers.cancel(t.slug, { idempotency_key: key(), expected_version: t.version, reason: "Batal" }, U.maker);
        const holder = await holdTransferRow(t.slug);

        const [first, second] = await raceUnderLock(holder, sendFirst ? send : cancel, sendFirst ? cancel : send);
        const sendResult = sendFirst ? first : second;
        const cancelResult = sendFirst ? second : first;

        // Exactly one of the two wins. The loser sees the new status, not the version it read.
        expect([sendResult.ok, cancelResult.ok].filter(Boolean)).toHaveLength(1);
        if (sendResult.ok) {
            expect(cancelResult).toMatchObject({ ok: false, error: { statusCode: 409 } });
            expect(await statusOf(t.slug)).toBe("IN_TRANSIT");
            expect(await sourceOf(fx.itemRm)).toEqual({ qty: 5, reserved: 2 });
            expect(await transitOf(fx.itemRm)).toEqual({ qty: 5, reserved: 0 });
            expect(await eventsOf(t.slug, "CANCEL")).toHaveLength(0);
        } else {
            expect(sendResult).toMatchObject({ ok: false, error: { statusCode: 409 } });
            expect(await statusOf(t.slug)).toBe("CANCELLED");
            expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 2 });
            expect(await transitOf(fx.itemRm)).toEqual({ qty: 0, reserved: 0 });
            expect(await eventsOf(t.slug, "SEND")).toHaveLength(0);
        }
        expect(await reservedOfLines(other.slug)).toEqual([2]);
        expect(await reservedOfLines(t.slug)).toEqual([0]);
        expect(await bookedByLines(fx.itemRm)).toBe((await sourceOf(fx.itemRm)).reserved);
        await expectBalanceBounds();
    });

    test("two parallel reductions of one line with different keys apply once; the other answers 409 STALE_VERSION", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await transfers.submit((await draft([{ item: fx.itemRm, qty: 8 }])).slug, act(), U.maker);
        const line = lineIds(t)[0]!;
        const targets = [6, 5];
        let call = 0;
        const reduce = () => {
            const reserved_qty = targets[call % targets.length]!;
            call += 1;
            return rawTransfers.reduceReservation(t.slug, { lines: [{ line_id: line, reserved_qty }], reason: "Stok rusak", expected_version: t.version, idempotency_key: key() }, U.maker);
        };

        const results = await bothUnderBalanceLock(fx.itemRm, reduce);

        expect(wins(results)).toHaveLength(1);
        expect(refusals(results)[0]).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        const won = wins(results)[0]!.items?.[0]?.reserved_qty ?? -1;
        expect(targets).toContain(won);
        expect(await reservedOfLines(t.slug)).toEqual([won]);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: won });
        expect(await eventsOf(t.slug, "RESERVATION_REDUCED")).toHaveLength(1);
        await expectBalanceBounds();
    });
});

describe("AB28: Cancel against a reduction releases once", () => {
    test.each([["reduction first", true], ["Cancel first", false]] as const)("under a held transfer-row lock, one wins and the booked quantity is counted once (%s)", async (_name, reduceFirst) => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const other = await draft([{ item: fx.itemRm, qty: 2 }]);
        const t = await transfers.submit((await draft([{ item: fx.itemRm, qty: 8 }])).slug, act(), U.maker);
        const reduce = () => rawTransfers.reduceReservation(t.slug, { lines: [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }], reason: "Stok rusak", expected_version: t.version, idempotency_key: key() }, U.maker);
        const cancel = () => rawTransfers.cancel(t.slug, { idempotency_key: key(), expected_version: t.version, reason: "Batal" }, U.maker);
        const holder = await holdTransferRow(t.slug);

        const [first, second] = await raceUnderLock(holder, reduceFirst ? reduce : cancel, reduceFirst ? cancel : reduce);
        const reduction = reduceFirst ? first : second;
        const cancellation = reduceFirst ? second : first;

        expect([reduction.ok, cancellation.ok].filter(Boolean)).toHaveLength(1);
        const events = { reduced: await eventsOf(t.slug, "RESERVATION_REDUCED"), cancelled: await eventsOf(t.slug, "CANCEL") };
        if (cancellation.ok) {
            // The Cancel released the whole line (8, not 6, and not twice); the reduction saw CANCELLED.
            expect(reduction).toMatchObject({ ok: false, error: { statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" } });
            expect(await statusOf(t.slug)).toBe("CANCELLED");
            expect(await reservedOfLines(t.slug)).toEqual([0]);
            expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 2 });
            expect(events.reduced).toHaveLength(0);
            expect(events.cancelled).toHaveLength(1);
        } else {
            // The reduction lowered 8 to 6; the Cancel read the old version and releases nothing.
            expect(cancellation).toMatchObject({ ok: false, error: { statusCode: 409, code: "STALE_VERSION" } });
            expect(await statusOf(t.slug)).toBe("PACKING_LIST");
            expect(await reservedOfLines(t.slug)).toEqual([6]);
            expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 8 });
            expect(events.reduced).toHaveLength(1);
            expect(events.cancelled).toHaveLength(0);
        }
        expect(await reservedOfLines(other.slug)).toEqual([2]);
        expect(await bookedByLines(fx.itemRm)).toBe((await sourceOf(fx.itemRm)).reserved);
        await expectBalanceBounds();
    });
});

describe("L381: create and adjust OUT take one balance lock (BR50, BR53)", () => {
    const adjustOut = (qty: number) =>
        adjust("RM", { item_id: fx.itemRm.id, location_slug: fx.source.slug, mode: "OUT", qty, reason: "Keluar uji", idempotency_key: key() }, ADJUSTER);

    test.each([["create first", true], ["adjust first", false]] as const)("with the balance row held, a create of 6 and an OUT of 6 against 10 never both commit (%s)", async (_name, createFirst) => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const create = () => draft([{ item: fx.itemRm, qty: 6 }]);
        const out = () => adjustOut(6);
        const holder = await holdBalance(fx.itemRm.id, fx.source.id);

        const [first, second] = await raceUnderLock<unknown, unknown>(holder, createFirst ? create : out, createFirst ? out : create);
        const created = createFirst ? first : second;
        const adjusted = createFirst ? second : first;

        expect([created.ok, adjusted.ok].filter(Boolean)).toHaveLength(1);
        const refused = created.ok ? adjusted : created;
        expect(refused).toMatchObject({ ok: false, error: { statusCode: 400, code: "STOCK_INSUFFICIENT" } });
        // The create booked 6 of 10, or the OUT took 6 and left Tersedia 4: never reserved 6 on a quantity of 4.
        expect(await sourceOf(fx.itemRm)).toEqual(created.ok ? { qty: 10, reserved: 6 } : { qty: 4, reserved: 0 });
        expect(await bookedByLines(fx.itemRm)).toBe((await sourceOf(fx.itemRm)).reserved);
        expect(await prisma.stockTransfer.count({ where: { source_warehouse_id: fx.source.id } })).toBe(created.ok ? 1 : 0);
        await expectBalanceBounds();
    });
});

describe("B9-F1 (D14): item Trash and an ITEM transfer create never both commit (BR50, SOP row 47)", () => {
    // Trash write of the item row, held open: the same row write as `trashItem`, without its guard.
    const holdItemTrash = (itemId: string) =>
        holdLock(async (tx) => { await tx.$queryRaw`UPDATE items SET deleted_at = now(), version = version + 1 WHERE id = ${itemId}`; });
    const trash = (item: { id: string }) => trashItem("RM", item.id, U.maker.email);

    test("Trash first: the create waits on the item row, then answers 400 Item tidak ditemukan and writes no line and no reservation", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const holder = await holdItemTrash(fx.itemRm.id);

        const created = settle(draft([{ item: fx.itemRm, qty: 6 }]));
        try {
            await waitForLockWaiters(1);
        } finally {
            await holder.release();
        }
        const outcome = await created;

        expect(outcome).toMatchObject({ ok: false, error: { statusCode: 400, code: "STOCK_TRANSFER_INVALID", message: "Item tidak ditemukan" } });
        expect((await prisma.item.findUniqueOrThrow({ where: { id: fx.itemRm.id } })).deleted_at).not.toBeNull();
        expect(await prisma.stockTransferItem.count({ where: { item_id: fx.itemRm.id } })).toBe(0);
        expect(await prisma.stockTransfer.count({ where: { source_warehouse_id: fx.source.id } })).toBe(0);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 0 });
        await expectBalanceBounds();
    });

    test("create first: the Trash waits on the item row the create holds, then answers 409 ITEM_HAS_ACTIVE_TRANSFER", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        // The create takes the item row lock (level 4) before the balance lock, so a held balance lock keeps it open with the item row locked.
        const holder = await holdBalance(fx.itemRm.id, fx.source.id);

        const [created, trashed] = await raceUnderLock(holder, () => draft([{ item: fx.itemRm, qty: 6 }]), () => trash(fx.itemRm));

        expect(created.ok).toBe(true);
        expect(trashed).toMatchObject({ ok: false, error: { statusCode: 409, code: "ITEM_HAS_ACTIVE_TRANSFER" } });
        expect((await prisma.item.findUniqueOrThrow({ where: { id: fx.itemRm.id } })).deleted_at).toBeNull();
        expect(await prisma.stockTransferItem.count({ where: { item_id: fx.itemRm.id } })).toBe(1);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 6 });
        expect(await bookedByLines(fx.itemRm)).toBe(6);
        await expectBalanceBounds();
    });
});

describe("F3 (r2): same-key parallel replays store one event, answer one stored response, and apply one effect (S11)", () => {
    /** Both calls answer the same document; one of them is the replay; the event row holds that one response. */
    async function expectOneStoredResponse(slug: string, action: string, results: Array<Settled<ResponseStockTransferDTO>>): Promise<ResponseStockTransferDTO[]> {
        expect(refusals(results)).toEqual([]);
        const answers = wins(results);
        expect(answers.filter((answer) => answer.replayed === true)).toHaveLength(1);
        const stored = await eventsOf(slug, action);
        expect(stored).toHaveLength(1);
        const first = answers.find((answer) => answer.replayed !== true)!;
        const replay = answers.find((answer) => answer.replayed === true)!;
        expect(wire(first)).toEqual(stored[0]?.response as unknown);
        // The replay is the stored response read back through the schema.
        expect(wire(replay)).toEqual(wire(ResponseStockTransferSchema.parse(stored[0]?.response)));
        return answers;
    }

    test("edit: one EDIT event, one response, one change of the reservation", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await draft([{ item: fx.itemRm, qty: 4 }]);
        const input = draftBody([{ item: fx.itemRm, qty: 7 }], { expected_version: t.version });

        const results = await bothUnderBalanceLock(fx.itemRm, () => rawTransfers.edit(t.slug, input, U.maker));

        const answers = await expectOneStoredResponse(t.slug, "EDIT", results);
        for (const answer of answers) expect(answer).toMatchObject({ status: "DRAFT", version: t.version + 1 });
        expect(await reservedOfLines(t.slug)).toEqual([7]);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 7 });
        await expectBalanceBounds();
    });

    test("Send: one SEND event, one response, one posting", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await ready([{ item: fx.itemRm, qty: 8 }], 5);
        const movements = await movementCount(fx.itemRm.id);
        const input = { idempotency_key: key(), expected_version: t.version };

        const results = await bothUnderBalanceLock(fx.itemRm, () => rawTransfers.send(t.slug, input, U.sender));

        const answers = await expectOneStoredResponse(t.slug, "SEND", results);
        for (const answer of answers) expect(answer).toMatchObject({ status: "IN_TRANSIT" });
        expect(await movementCount(fx.itemRm.id)).toBe(movements + 2);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 5, reserved: 0 });
        expect(await transitOf(fx.itemRm)).toEqual({ qty: 5, reserved: 0 });
        await expectBalanceBounds();
    });

    test("Cancel: one CANCEL event, one response, one release", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const other = await draft([{ item: fx.itemRm, qty: 2 }]);
        const t = await draft([{ item: fx.itemRm, qty: 8 }]);
        const input = { idempotency_key: key(), expected_version: t.version, reason: "Batal" };

        const results = await bothUnderBalanceLock(fx.itemRm, () => rawTransfers.cancel(t.slug, input, U.maker));

        const answers = await expectOneStoredResponse(t.slug, "CANCEL", results);
        for (const answer of answers) expect(answer).toMatchObject({ status: "CANCELLED" });
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 2 });
        expect(await reservedOfLines(other.slug)).toEqual([2]);
        await expectBalanceBounds();
    });

    test("reduction: one RESERVATION_REDUCED event, one response, one release", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const t = await transfers.submit((await draft([{ item: fx.itemRm, qty: 8 }])).slug, act(), U.maker);
        const input = { lines: [{ line_id: lineIds(t)[0]!, reserved_qty: 6 }], reason: "Stok rusak", expected_version: t.version, idempotency_key: key() };

        const results = await bothUnderBalanceLock(fx.itemRm, () => rawTransfers.reduceReservation(t.slug, input, U.maker));

        const answers = await expectOneStoredResponse(t.slug, "RESERVATION_REDUCED", results);
        for (const answer of answers) expect(answer.items?.[0]).toMatchObject({ reserved_qty: 6 });
        expect(await reservedOfLines(t.slug)).toEqual([6]);
        expect(await sourceOf(fx.itemRm)).toEqual({ qty: 10, reserved: 6 });
        await expectBalanceBounds();
    });
});
