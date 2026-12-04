import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as countModule from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import * as decisionService from "../../../modules/application/warehouse/stock-opname/decision/decision.service.js";
import { adjust } from "../../../modules/application/warehouse/item-stock/stock/stock.service.js";
import type { RequestStockTransferDTO, ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { holdLock, holdWarehouseLock, lockWaiters, waitUntil } from "../../fixtures/race.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { rawTransfers, transfers } from "../../fixtures/transfer-api.js";
import { MAKER, TRF_PREFIX, cleanupTransferFixtures, itemBalance, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { cleanupItemStock, newItem, newWarehouse, postStock } from "../item-stock/stock.fixture.js";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createItemOpnameRow, createPerson, startItemOpname, type Person } from "./fixtures.js";

// S7c2 item opname races (ADR 0025 → Consequences; stock-opname flow.md → Lock order (ITEM); item-stock flow.md → Lock order (S7c2 row);
// AB5, BR8, BR57, BR58, BR59, BR61; D12, D14, S11, T07, T08, L381). Every race holds one lock in a test transaction, starts both
// calls, waits until the database shows them waiting, and releases the lock. The order of the two calls is then fixed by the
// lock queue, not by timing. Each race ends with the invariant of its domain: no lost write, one effect, one winner.
// RED of this file comes from a mutation of the guard of each race; the report of task T14 records each one (L036, L009).

const P = "ior-";
const SBY = `${P}gfg-sby`;
const all: WarehouseScope = { all: true };
const key = () => crypto.randomUUID();

// add item and corrections answer `{ result, document_number }` for the activity log; these tests read the result.
const countService = {
    ...countModule,
    addItem: async (...args: Parameters<typeof countModule.addItem>) => (await countModule.addItem(...args)).result,
    correct: async (...args: Parameters<typeof countModule.correct>) => (await countModule.correct(...args)).result,
};

let pj: Person;
let approver: Person;

async function clean() {
    await cleanupOpnames(P);
    await cleanupItemStock(P);
    await cleanupOpnames(TRF_PREFIX);
    await cleanupTransferFixtures();
    await resetTransferPolicy();
}

beforeEach(async () => {
    await cleanupRbacFixtures("ior");
    await clean();
    pj = await createPerson("ior", "pj", ["warehouse:read", PERM.read, PERM.write]);
    approver = await createPerson("ior", "approver", ["warehouse:read", PERM.read, PERM.approve]);
});
afterEach(async () => {
    await clean();
    await cleanupRbacFixtures("ior");
});

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
const settle = <T,>(promise: Promise<T>): Promise<Settled<T>> => promise.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
const wins = <T,>(results: Array<Settled<T>>): T[] => results.flatMap((result) => (result.ok ? [result.value] : []));
const refusals = (results: Array<Settled<unknown>>): unknown[] => results.flatMap((result) => (result.ok ? [] : [result.error]));

/**
 * Starts `first`, waits until it waits on the held lock, starts `second`, waits until both wait, then releases. A call that
 * settles before it waits did not meet the lock: the wait ends and the assertions of the test judge the result. The lock is
 * released in `finally`, so a failed setup never leaves a held transaction behind.
 */
async function raceUnderLock<A, B>(holder: { release: () => Promise<void> }, first: () => Promise<A>, second: () => Promise<B>): Promise<[Settled<A>, Settled<B>]> {
    let firstDone = false;
    let secondDone = false;
    const a = settle(first()).then((result) => { firstDone = true; return result; });
    let b: Promise<Settled<B>> = Promise.resolve({ ok: false, error: new Error("the second call did not start") });
    try {
        await waitUntil(async () => firstDone || (await lockWaiters()) >= 1, "the first call waiting on the held lock");
        b = settle(second()).then((result) => { secondDone = true; return result; });
        await waitUntil(async () => firstDone || secondDone || (await lockWaiters()) >= 2, "both calls waiting on the held lock");
    } finally {
        await holder.release();
    }
    return [await a, await b];
}

/** Two identical calls started under the held lock: both wait, then run one after the other. */
const bothUnderLock = <T,>(holder: { release: () => Promise<void> }, call: () => Promise<T>) => raceUnderLock(holder, call, call);

const holdOpnameRow = (opnameId: string) =>
    holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM stock_opnames WHERE id = ${opnameId}::uuid FOR UPDATE`; });
const holdBalance = (itemId: string, warehouseId: string) =>
    holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM item_stock_balances WHERE item_id = ${itemId} AND warehouse_id = ${warehouseId} AND stock_condition = 'GOOD'::"StockCondition" FOR UPDATE`; });

const statusOf = async (opnameId: string) => (await prisma.stockOpname.findUniqueOrThrow({ where: { id: opnameId } })).status;
const lineOfItem = (opnameId: string, itemId: string) => prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: opnameId, item_id: itemId } });
const goodOf = (itemId: string, warehouseId: string) => itemBalance(itemId, warehouseId);

describe("AB5, BR58: 'Mulai hitung' against an item adjust under a held Warehouse lock (stock-opname flow.md → Lock order (ITEM))", () => {
    const setup = async () => {
        const warehouseId = await newWarehouse({ slug: SBY, name: "IOR Gudang SBY", types: ["FINISH_GOODS"] });
        const itemId = await newItem("FG", `${P}a`, "IOR A");
        await postStock(warehouseId, [{ itemId, itemType: "FG", delta: 10 }]);
        const opname = await createItemOpnameRow({ warehouseId, pjId: pj.id, status: "PLANNED" });
        return { warehouseId, itemId, opname };
    };

    test.each([["start first", true], ["adjust first", false]] as const)("one commits before the cutoff or sees the freeze, never after it (%s)", async (_name, startFirst) => {
        const { warehouseId, itemId, opname } = await setup();
        const start = () => countService.start(opname.slug, actorOf(pj), all);
        const addFive = () => adjust("FG", { item_id: itemId, location_slug: SBY, mode: "IN", qty: 5, reason: "Masuk uji", idempotency_key: key() }, { id: pj.id, email: pj.email });
        const holder = await holdWarehouseLock(warehouseId);

        const [first, second] = await raceUnderLock<unknown, unknown>(holder, startFirst ? start : addFive, startFirst ? addFive : start);
        const started = startFirst ? first : second;
        const adjusted = startFirst ? second : first;

        expect(started.ok).toBe(true);
        const header = await prisma.stockOpname.findUniqueOrThrow({ where: { id: opname.id } });
        const line = await lineOfItem(opname.id, itemId);
        const movements = await prisma.itemStockMovement.findMany({ where: { item_id: itemId }, orderBy: { id: "asc" } });
        expect(header.status).toBe("COUNTING");
        expect(header.started_at).not.toBeNull();
        if (startFirst) {
            // The start took the Warehouse first: the adjust waited, then saw the active opname.
            expect(adjusted).toMatchObject({ ok: false, error: { statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" } });
            expect(Number(line.system_qty)).toBe(10);
            expect(await goodOf(itemId, warehouseId)).toEqual({ qty: 10, reserved: 0 });
            expect(movements).toHaveLength(1);
        } else {
            // The adjust committed first: its quantity is in the snapshot (BR58).
            expect(adjusted.ok).toBe(true);
            expect(Number(line.system_qty)).toBe(15);
            expect(await goodOf(itemId, warehouseId)).toEqual({ qty: 15, reserved: 0 });
            expect(movements).toHaveLength(2);
        }
        // The invariant of both orders: the snapshot equals the balance, and no movement is later than the cutoff.
        expect(Number(line.system_qty)).toBe((await goodOf(itemId, warehouseId)).qty);
        for (const movement of movements) expect(movement.created_at.getTime()).toBeLessThanOrEqual(header.started_at!.getTime());
    });
});

describe("BR57, BR58: 'Mulai hitung' against an ITEM transfer create at the source (transfer flow.md → S7c2)", () => {
    let fx: TransferFixture;
    beforeEach(async () => {
        await ensureSystemWarehouse();
        fx = await seedTransferFixture();
    });

    const draftBody = (qty: number): RequestStockTransferDTO => ({
        entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
        items: [{ item_id: fx.itemRm.id, qty }], idempotency_key: key(),
    });
    const reservedOfLines = async () => (await prisma.stockTransferItem.findMany({ where: { item_id: fx.itemRm.id } })).map((line) => line.reserved_qty.toNumber());

    test.each([["start first", true], ["create first", false]] as const)("the create books Dipesan before the cutoff or answers 409 after it (%s)", async (_name, startFirst) => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const opname = await createItemOpnameRow({ warehouseId: fx.source.id, pjId: pj.id, status: "PLANNED" });
        const start = () => countService.start(opname.slug, actorOf(pj), all);
        const create = () => transfers.create(draftBody(6), MAKER);
        const holder = await holdWarehouseLock(fx.source.id);

        const [first, second] = await raceUnderLock<unknown, unknown>(holder, startFirst ? start : create, startFirst ? create : start);
        const started = startFirst ? first : second;
        const created = startFirst ? second : first;

        expect(started.ok).toBe(true);
        expect(await statusOf(opname.id)).toBe("COUNTING");
        // BR58: the snapshot is the GOOD on hand, Dipesan included, whatever the order.
        expect(Number((await lineOfItem(opname.id, fx.itemRm.id)).system_qty)).toBe(10);
        if (startFirst) {
            expect(created).toMatchObject({ ok: false, error: { statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" } });
            expect(await goodOf(fx.itemRm.id, fx.source.id)).toEqual({ qty: 10, reserved: 0 });
            expect(await prisma.stockTransfer.count({ where: { source_warehouse_id: fx.source.id } })).toBe(0);
            expect(await reservedOfLines()).toEqual([]);
        } else {
            expect(created.ok).toBe(true);
            expect(await goodOf(fx.itemRm.id, fx.source.id)).toEqual({ qty: 10, reserved: 6 });
            expect(await prisma.stockTransfer.count({ where: { source_warehouse_id: fx.source.id } })).toBe(1);
            expect(await reservedOfLines()).toEqual([6]);
        }
    });
});

describe("BR61, AB28: an opname post against a reservation reduction on one balance (item-stock flow.md → Lock order)", () => {
    let fx: TransferFixture;
    beforeEach(async () => {
        await ensureSystemWarehouse();
        fx = await seedTransferFixture();
    });

    test.each([["post first", true], ["reduction first", false]] as const)("one order and no lost write: on hand 6 from the count, Dipesan 5 from the reduction (%s)", async (_name, postFirst) => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const created = await transfers.create({
            entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
            items: [{ item_id: fx.itemRm.id, qty: 8 }], idempotency_key: key(),
        }, MAKER);
        const t = await transfers.submit(created.slug, { idempotency_key: key() }, MAKER);
        const lineId = (t.items ?? [])[0]!.id;
        // The real start freezes the Warehouse. The count of the item is 6 against a system quantity of 10: outside the tolerance.
        const opname = await startItemOpname(fx.source.id, pj);
        const lines = await prisma.stockOpnameItem.findMany({ where: { stock_opname_id: opname.id }, select: { id: true, item_id: true, system_qty: true } });
        const items = lines.map((line) => ({ line_id: line.id, counted_qty: line.item_id === fx.itemRm.id ? 6 : line.system_qty.toNumber() }));
        await countService.saveCounts(opname.slug, { items }, actorOf(pj), all);
        expect((await countService.finish(opname.slug, actorOf(pj), all)).status).toBe("WAITING_APPROVAL");
        const approve = () => decisionService.approve(opname.slug, { idempotency_key: key() }, actorOf(approver), all);
        const reduce = (): Promise<ResponseStockTransferDTO> =>
            rawTransfers.reduceReservation(t.slug, { lines: [{ line_id: lineId, reserved_qty: 5 }], reason: "Stok rusak", expected_version: t.version, idempotency_key: key() }, MAKER);
        const holder = await holdBalance(fx.itemRm.id, fx.source.id);

        const results = await raceUnderLock<unknown, unknown>(holder, postFirst ? approve : reduce, postFirst ? reduce : approve);

        expect(refusals(results)).toEqual([]);
        expect(wins(results)).toHaveLength(2);
        // Both writes are in the balance: the count set on hand to 6, the reduction set Dipesan to 5.
        expect(await goodOf(fx.itemRm.id, fx.source.id)).toEqual({ qty: 6, reserved: 5 });
        expect((await prisma.stockTransferItem.findMany({ where: { transfer: { slug: t.slug } } })).map((line) => line.reserved_qty.toNumber())).toEqual([5]);
        expect(await statusOf(opname.id)).toBe("POSTED");
        const movements = await prisma.itemStockMovement.findMany({ where: { item_id: fx.itemRm.id, stock_opname_id: opname.id } });
        expect(movements.map((movement) => [Number(movement.qty_before), Number(movement.qty_after)])).toEqual([[10, 6]]);
        expect(await prisma.stockTransferEvent.count({ where: { transfer: { slug: t.slug }, action: "RESERVATION_REDUCED" } })).toBe(1);
    });
});

describe("BR59, S11, T08: two corrections with one key (stock-opname flow.md → Lock order (ITEM), N4)", () => {
    test("two parallel identical corrections apply once: one correction row, one new result, one replay", async () => {
        const warehouseId = await newWarehouse({ slug: SBY, name: "IOR Gudang SBY", types: ["FINISH_GOODS"] });
        const a = await newItem("FG", `${P}a`, "IOR A");
        const b = await newItem("FG", `${P}b`, "IOR B");
        await postStock(warehouseId, [{ itemId: a, itemType: "FG", delta: 10 }, { itemId: b, itemType: "FG", delta: 4 }]);
        const opname = await createItemOpnameRow({ warehouseId, pjId: pj.id, status: "PLANNED" });
        await countService.start(opname.slug, actorOf(pj), all);
        const lineA = await lineOfItem(opname.id, a);
        const lineB = await lineOfItem(opname.id, b);
        await countService.saveCounts(opname.slug, { items: [{ line_id: lineA.id, counted_qty: 10 }, { line_id: lineB.id, counted_qty: 4 }] }, actorOf(pj), all);
        expect((await countService.finish(opname.slug, actorOf(pj), all)).status).toBe("COUNTED");
        const input = { idempotency_key: key(), reason: "Hitung ulang rak A", items: [{ line_id: lineA.id, counted_qty: 8 }] };
        const holder = await holdOpnameRow(opname.id);

        const results = await bothUnderLock(holder, () => countService.correct(opname.slug, input, actorOf(pj), all));

        expect(refusals(results)).toEqual([]);
        const answers = wins(results);
        expect(answers.filter((answer) => answer.replayed === false)).toHaveLength(1);
        expect(answers.filter((answer) => answer.replayed === true)).toHaveLength(1);
        for (const answer of answers) expect(answer.status).toBe("WAITING_APPROVAL");
        const corrections = await prisma.stockOpnameCountCorrection.findMany({ where: { stock_opname_id: opname.id } });
        expect(corrections).toHaveLength(1);
        expect(corrections[0]).toMatchObject({ stock_opname_item_id: lineA.id, reason: "Hitung ulang rak A", idempotency_key: input.idempotency_key });
        expect([Number(corrections[0]!.before_qty), Number(corrections[0]!.corrected_qty)]).toEqual([10, 8]);
        const after = await lineOfItem(opname.id, a);
        expect([Number(after.counted_qty), Number(after.initial_counted_qty)]).toEqual([8, 10]);
        expect(await statusOf(opname.id)).toBe("WAITING_APPROVAL");
    });
});

describe("S11, T08: two corrections with one key on two opnames (be r1 B5-F2)", () => {
    test("one opname takes the key; the other answers 409 IDEMPOTENCY_CONFLICT and writes nothing", async () => {
        // Two COUNTED opnames in two Warehouses. Each has one line with a count of its system quantity.
        const counted = async (slug: string, sku: string, qty: number) => {
            const warehouseId = await newWarehouse({ slug, name: `IOR ${slug}`, types: ["FINISH_GOODS"] });
            const item = await newItem("FG", `${P}${sku}`, `IOR ${sku}`);
            await postStock(warehouseId, [{ itemId: item, itemType: "FG", delta: qty }]);
            const opname = await createItemOpnameRow({ warehouseId, pjId: pj.id, status: "PLANNED" });
            await countService.start(opname.slug, actorOf(pj), all);
            const line = await lineOfItem(opname.id, item);
            // The start lists every live FG item, so each line takes its own system quantity as its count.
            const lines = await prisma.stockOpnameItem.findMany({ where: { stock_opname_id: opname.id }, select: { id: true, system_qty: true } });
            await countService.saveCounts(opname.slug, { items: lines.map((row) => ({ line_id: row.id, counted_qty: row.system_qty.toNumber() })) }, actorOf(pj), all);
            expect((await countService.finish(opname.slug, actorOf(pj), all)).status).toBe("COUNTED");
            return { opname, line };
        };
        const first = await counted(`${P}gfg-x1`, "x1", 10);
        const second = await counted(`${P}gfg-x2`, "x2", 4);
        const sharedKey = key();
        const correctOn = (target: typeof first, qty: number) =>
            () => countService.correct(target.opname.slug, { idempotency_key: sharedKey, reason: "Hitung ulang rak A", items: [{ line_id: target.line.id, counted_qty: qty }] }, actorOf(pj), all);
        // Both corrections pass the key read, then wait on the line locks. Without a lock on the key, both would write.
        const holder = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM stock_opname_items WHERE id = ANY(${[first.line.id, second.line.id]}::uuid[]) FOR UPDATE`;
        });

        const results = await raceUnderLock(holder, correctOn(first, 8), correctOn(second, 3));

        expect(wins(results)).toHaveLength(1);
        expect(refusals(results)).toMatchObject([{ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" }]);
        const rows = await prisma.stockOpnameCountCorrection.findMany({ where: { idempotency_key: sharedKey } });
        expect(rows).toHaveLength(1);
        expect(new Set(rows.map((row) => row.stock_opname_id)).size).toBe(1);
    });
});

describe("AC15, BR13: two parallel add item of one item (stock-opname flow.md → Lock order (ITEM))", () => {
    test("one adds the line with its count; the other answers 409 STOCK_OPNAME_ITEM_EXISTS and writes nothing", async () => {
        const warehouseId = await newWarehouse({ slug: SBY, name: "IOR Gudang SBY", types: ["FINISH_GOODS"] });
        const a = await newItem("FG", `${P}a`, "IOR A");
        await postStock(warehouseId, [{ itemId: a, itemType: "FG", delta: 10 }]);
        const opname = await createItemOpnameRow({ warehouseId, pjId: pj.id, status: "PLANNED" });
        await countService.start(opname.slug, actorOf(pj), all);
        // An item created after the start is not a line: the add is the only way in.
        const c = await newItem("FG", `${P}c`, "IOR C");
        const linesBefore = await prisma.stockOpnameItem.count({ where: { stock_opname_id: opname.id } });
        // Two keys: the keys differ, so only the item decides.
        const add = () => countService.addItem(opname.slug, { item_id: c, counted_qty: 20, idempotency_key: key() }, actorOf(pj), all);
        const holder = await holdOpnameRow(opname.id);

        const results = await bothUnderLock(holder, add);

        expect(wins(results)).toHaveLength(1);
        expect(refusals(results)).toHaveLength(1);
        expect(refusals(results)[0]).toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_ITEM_EXISTS" });
        const rows = await prisma.stockOpnameItem.findMany({ where: { stock_opname_id: opname.id, item_id: c } });
        expect(rows).toHaveLength(1);
        expect([Number(rows[0]!.system_qty), Number(rows[0]!.counted_qty)]).toEqual([0, 20]);
        expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: opname.id } })).toBe(linesBefore + 1);
        expect(await statusOf(opname.id)).toBe("COUNTING");
    });
});
