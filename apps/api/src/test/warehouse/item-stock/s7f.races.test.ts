import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import { lockItemStockItems, lockItemStockOutlets, postItemStockEntries } from "../../../lib/item-stock-ledger.js";
import * as countModule from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import { adjust } from "../../../modules/application/warehouse/item-stock/outlet/outlet.service.js";
import { softDelete as softDeleteOutlet } from "../../../modules/application/outlet/outlet.service.js";
import type { RequestStockTransferDTO, ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { holdLock, holdWarehouseLock, waitForLockWaiters } from "../../fixtures/race.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { rawTransfers, transfers } from "../../fixtures/transfer-api.js";
import { MAKER, OTHER, TRF_PREFIX, actorOf as transferActorOf, cleanupTransferFixtures, itemBalance, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createItemOpnameRow, createPerson, type Person } from "../stock-opname/fixtures.js";
import { newOutlet, postOutletStock, type OutletFixture } from "./outlet/outlet.fixture.js";

// S7f race tests (README BR77, BR78, BR82, BR86, AB37, AB38; flow.md → S7f Lock order; L381, D12, D14, S11, T07, T08).
// Each race either runs parallel calls and checks the invariant from the database (AB37, AB38), or holds one lock in a test transaction,
// starts the calls, waits until the database shows them waiting, then releases it. The lock queue then fixes the order, not the timing.
// RED of this file comes from a mutation of the guard or the lock of each group; the task report records each one (L036, L009).

const OUTLET_PREFIX = "orc-";
const PREFIX = "orc";
const W = PERMISSIONS.warehouse;
const O_TRANSFER = PERMISSIONS.outlet.itemStockTransfer;
const O_READ = PERMISSIONS.outlet.itemStockRead;
const FROZEN = { statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" } as const;
const all: WarehouseScope = { all: true };

const OUTLET_ACTOR = transferActorOf("bbbbbbbb-0000-0000-0000-0000000015a1", "t15-outlet@test.local", [O_READ, O_TRANSFER]);
const DEST_USER = transferActorOf("bbbbbbbb-0000-0000-0000-0000000015a2", "t15-dest@test.local", [W.read, W.transferReceive]);
const APPROVER = transferActorOf("bbbbbbbb-0000-0000-0000-0000000015a3", "t15-approver@test.local", [W.read, W.transferApproveReceive, W.transferApproveLoss]);
const ADJUST_ACTOR = { id: TEST_STAFF_ID, email: "t15-adjust@test.local" };

let fx: TransferFixture;
let transit: { id: string };
let tp: OutletFixture;
let pj: Person;

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
const settle = <T,>(promise: Promise<T>): Promise<Settled<T>> =>
    promise.then((value): Settled<T> => ({ ok: true, value }), (error: unknown): Settled<T> => ({ ok: false, error }));

/** Starts `first`, waits until it waits on the held lock, starts `second`, waits until both wait, then releases (as s7e.races.test.ts). */
async function raceUnderLock<A, B>(
    holder: { release: () => Promise<void> },
    first: () => Promise<A>,
    second: () => Promise<B>,
): Promise<[Settled<A>, Settled<B>]> {
    let firstDone = false;
    let secondDone = false;
    const a = settle(first()).then((result) => { firstDone = true; return result; });
    let b: Promise<Settled<B>> = Promise.resolve({ ok: false as const, error: new Error("the second call did not start") });
    try {
        await waitUntilCount(1, () => firstDone);
        b = settle(second()).then((result) => { secondDone = true; return result; });
        await waitUntilCount(2, () => firstDone || secondDone);
    } finally {
        await holder.release();
    }
    return [await a, await b];
}

// Waits until the database shows `count` lock waiters, or until a call settled before it waited.
async function waitUntilCount(count: number, settled: () => boolean): Promise<void> {
    for (let attempt = 0; attempt < 400; attempt += 1) {
        if (settled()) return;
        const waiting = await prisma.$queryRaw<Array<{ waiting: number }>>`
            SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        if ((waiting[0]?.waiting ?? 0) >= count) return;
        await Bun.sleep(25);
    }
    throw new Error(`waiting for ${count} lock waiter(s) timed out`);
}

// Orders the two calls: `firstIs` runs first in the lock queue. The result keeps the names of the calls.
async function orderedRace<A, B>(holder: { release: () => Promise<void> }, a: () => Promise<A>, b: () => Promise<B>, aFirst: boolean) {
    const [first, second] = await raceUnderLock<unknown, unknown>(holder, aFirst ? a : b, aFirst ? b : a);
    return aFirst ? { a: first as Settled<A>, b: second as Settled<B> } : { a: second as Settled<A>, b: first as Settled<B> };
}

async function clean() {
    // Outlet ends first (Restrict): the transfers of the outlets, their rows, the outlet rows, the supply rows, then the Warehouse fixtures.
    const ofOutlet = { OR: [{ source_outlet: { slug: { startsWith: OUTLET_PREFIX } } }, { destination_outlet: { slug: { startsWith: OUTLET_PREFIX } } }] };
    const owned = { outlet: { slug: { startsWith: OUTLET_PREFIX } } };
    await prisma.itemStockMovement.deleteMany({ where: { OR: [owned, { stock_transfer: ofOutlet }] } });
    await prisma.stockTransferEvent.deleteMany({ where: { transfer: ofOutlet } });
    await prisma.stockTransferResolution.deleteMany({ where: { transfer: ofOutlet } });
    await prisma.stockTransferReceiptItem.deleteMany({ where: { receipt: { transfer: ofOutlet } } });
    await prisma.stockTransferReceipt.deleteMany({ where: { transfer: ofOutlet } });
    await prisma.stockTransferItem.deleteMany({ where: { transfer: ofOutlet } });
    await prisma.stockTransfer.deleteMany({ where: ofOutlet });
    await prisma.itemStockBalance.deleteMany({ where: owned });
    await prisma.outletWarehouse.deleteMany({ where: owned });
    await cleanupOpnames(TRF_PREFIX);
    await cleanupTransferFixtures();
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: OUTLET_PREFIX } } });
    await resetTransferPolicy();
}

beforeEach(async () => {
    await cleanupRbacFixtures(PREFIX);
    await clean();
    transit = await ensureSystemWarehouse();
    fx = await seedTransferFixture();
    tp = await newOutlet(OUTLET_PREFIX, "tp");
    // fx.source supplies OTL-TP for the Kiriman and fx.destination supplies it for the Retur.
    await prisma.outletWarehouse.createMany({ data: [
        { outlet_id: tp.id, warehouse_id: fx.source.id, priority: 1 },
        { outlet_id: tp.id, warehouse_id: fx.destination.id, priority: 2 },
    ] });
    pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write]);
    await seedItemStock(fx.itemFg, "FG", fx.source.id, 20);
});
afterEach(async () => {
    await clean();
    await cleanupRbacFixtures(PREFIX);
});

const key = () => crypto.randomUUID();
const act = (over: { expected_version?: number; reason?: string } = {}) => ({ idempotency_key: key(), ...over });
const lineId = (t: ResponseStockTransferDTO) => (t.items ?? [])[0]!.id;
const versionOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug }, select: { version: true } })).version;
const statusOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug } })).status;
const outletBalance = async (outletId: string, condition: "GOOD" | "RETURN" = "GOOD") => {
    const row = await prisma.itemStockBalance.findFirst({ where: { item_id: fx.itemFg.id, outlet_id: outletId, stock_condition: condition } });
    return { qty: Number(row?.qty ?? 0), reserved: Number(row?.reserved_qty ?? 0) };
};

const kirimanBody = (qty: number): RequestStockTransferDTO => ({
    entity_type: "FG", source_warehouse_slug: fx.source.slug, destination_outlet_slug: tp.slug, items: [{ item_id: fx.itemFg.id, qty }], idempotency_key: key(),
});
/** A Kiriman at READY_TO_SEND with `qty` prepared, through the send approval (the switch is on). */
async function ready(qty: number): Promise<ResponseStockTransferDTO> {
    const packing = await transfers.submit((await transfers.create(kirimanBody(qty), MAKER)).slug, act(), MAKER);
    const prepared = await transfers.prepare(packing.slug, { items: [{ line_id: lineId(packing), prepared_qty: qty }], idempotency_key: key() }, MAKER);
    const pending = await transfers.requestSend(prepared.slug, act(), MAKER);
    return transfers.approveSend(pending.slug, act(), OTHER);
}
const sent = async (qty: number) => transfers.send((await ready(qty)).slug, act(), MAKER);
const outletReceipt = (t: ResponseStockTransferDTO, qty: number, idempotency_key: string = key()) =>
    rawTransfers.outletReceipt(t.slug, { expected_version: t.version, lines: [{ item_id: fx.itemFg.id, received_qty: qty }], idempotency_key }, OUTLET_ACTOR);

const returBody = (qty: number): RequestStockTransferDTO => ({
    entity_type: "FG", source_outlet_slug: tp.slug, destination_warehouse_slug: fx.destination.slug,
    items: [{ item_id: fx.itemFg.id, qty, stock_condition: "RETURN" }], idempotency_key: key(),
});
const retur = (qty: number) => transfers.create(returBody(qty), OUTLET_ACTOR);

describe("AB37, BR77: parallel outlet receipts of one Kiriman (S11, T07, T08)", () => {
    test("six receipts of the whole 5 with different keys: one wins, the others are refused, and the outlet gets GOOD 5 once", async () => {
        const t = await sent(5);

        const results = await Promise.allSettled(Array.from({ length: 6 }, () => outletReceipt(t, 5)));

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        for (const result of results) if (result.status === "rejected") expect(result.reason).toMatchObject({ statusCode: 409 });
        expect(await outletBalance(tp.id)).toEqual({ qty: 5, reserved: 0 });
        expect(await itemBalance(fx.itemFg.id, transit.id)).toEqual({ qty: 0, reserved: 0 });
        expect(await prisma.stockTransferReceipt.count({ where: { transfer: { slug: t.slug } } })).toBe(1);
        expect(await prisma.itemStockMovement.count({ where: { outlet_id: tp.id } })).toBe(1);
        expect(await statusOf(t.slug)).toBe("COMPLETED");
    });

    test("six identical retries with one key post once and answer one result (replay)", async () => {
        const t = await sent(5);
        const retryKey = key();

        const results = await Promise.allSettled(Array.from({ length: 6 }, () => outletReceipt(t, 5, retryKey)));

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(6);
        expect(new Set(results.map((result) => (result as PromiseFulfilledResult<ResponseStockTransferDTO>).value.version)).size).toBe(1);
        expect(await outletBalance(tp.id)).toEqual({ qty: 5, reserved: 0 });
        expect(await prisma.stockTransferReceipt.count({ where: { transfer: { slug: t.slug } } })).toBe(1);
        expect(await prisma.stockTransferEvent.count({ where: { transfer: { slug: t.slug }, action: "OUTLET_RECEIPT" } })).toBe(1);
    });
});

describe("AB38, BR78, BR82: two Retur drafts on the RETURN of one outlet", () => {
    beforeEach(async () => {
        await postOutletStock(tp.id, [{ itemId: fx.itemFg.id, condition: "RETURN", delta: 4 }]);
    });

    test("two drafts of 3 against RETURN 4 in parallel: one is created, the other answers 400 STOCK_INSUFFICIENT, and Dipesan is 3", async () => {
        const results = await Promise.allSettled([retur(3), retur(3)]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const refused = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
        expect(refused.reason).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await outletBalance(tp.id, "RETURN")).toEqual({ qty: 4, reserved: 3 });
        expect(await prisma.stockTransfer.count({ where: { source_outlet_id: tp.id } })).toBe(1);
    });

    test("with the balance row held, both drafts wait, and one still wins (L381, T07)", async () => {
        const holder = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM item_stock_balances WHERE outlet_id = ${tp.id} AND item_id = ${fx.itemFg.id} AND stock_condition = 'RETURN' FOR UPDATE`;
        });

        const [first, second] = await raceUnderLock(holder, () => retur(3), () => retur(3));

        expect([first.ok, second.ok].filter(Boolean)).toHaveLength(1);
        const refused = [first, second].find((result) => !result.ok) as { ok: false; error: unknown };
        expect(refused.error).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await outletBalance(tp.id, "RETURN")).toEqual({ qty: 4, reserved: 3 });
    });
});

describe("L381, BR76, A34: an outlet soft delete (a held outlet row lock) against an adjust at the outlet", () => {
    let lone: OutletFixture;
    beforeEach(async () => {
        lone = await newOutlet(OUTLET_PREFIX, "lone");
    });
    const holdOutlet = () => holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${lone.id} FOR UPDATE`; });
    const doAdjust = () => adjust({ item_id: fx.itemFg.id, outlet_slug: lone.slug, qty: 5, reason: "Saldo uji", idempotency_key: key() }, ADJUST_ACTOR);
    const doDelete = () => softDeleteOutlet(lone.slug, "t15-delete@test.local");

    test.each([["adjust first", true], ["delete first", false]] as const)("the outlet is never in Trash with item stock on it (%s)", async (_name, adjustFirst) => {
        const holder = await holdOutlet();

        const { a: adjusted, b: deleted } = await orderedRace(holder, doAdjust, doDelete, adjustFirst);

        const row = await prisma.outlet.findUniqueOrThrow({ where: { id: lone.id } });
        const stock = await outletBalance(lone.id);
        if (adjustFirst) {
            expect(adjusted.ok).toBe(true);
            expect(deleted).toMatchObject({ ok: false, error: { statusCode: 409, code: "OUTLET_ITEM_STOCK_EXISTS" } });
            expect(row.deleted_at).toBeNull();
            expect(stock.qty).toBe(5);
        } else {
            expect(deleted.ok).toBe(true);
            expect(adjusted).toMatchObject({ ok: false, error: { statusCode: 400, code: "STOCK_LOCATION_INVALID" } });
            expect(row.deleted_at).not.toBeNull();
            expect(stock.qty).toBe(0);
        }
        expect(await prisma.itemStockMovement.count({ where: { outlet_id: lone.id } })).toBe(adjustFirst ? 1 : 0);
    });

    // D14, A34: the posting holds the outlet FOR SHARE and has written a balance that is not committed. The delete starts then and waits
    // on its FOR UPDATE; when the posting commits, the delete reads the balance after the lock and refuses (not before it).
    test("a posting holds the outlet lock, the delete starts, then the posting commits: the delete refuses with 409 OUTLET_ITEM_STOCK_EXISTS", async () => {
        const holder = await holdLock(async (tx) => {
            await lockItemStockOutlets(tx, [lone.id]);
            await lockItemStockItems(tx, [fx.itemFg.id]);
            await postItemStockEntries(
                tx,
                [{ item_id: fx.itemFg.id, item_type: "FG", outlet_id: lone.id, stock_condition: "GOOD", delta: 5 }],
                { posting_group_id: randomUUID(), actor: ADJUST_ACTOR.email, reason: "Saldo uji" },
            );
        });
        let deleteDone = false;

        const deleting = settle(doDelete()).then((result) => { deleteDone = true; return result; });
        try {
            await waitUntilCount(1, () => deleteDone);
        } finally {
            await holder.release();
        }
        const deleted = await deleting;

        expect(deleted).toMatchObject({ ok: false, error: { statusCode: 409, code: "OUTLET_ITEM_STOCK_EXISTS" } });
        expect((await prisma.outlet.findUniqueOrThrow({ where: { id: lone.id } })).deleted_at).toBeNull();
        expect((await outletBalance(lone.id)).qty).toBe(5);
        expect(await prisma.itemStockMovement.count({ where: { outlet_id: lone.id } })).toBe(1);
    });
});

describe("L381, BR86, AC162: 'Mulai hitung' against a Kiriman send under a held source Warehouse lock", () => {
    let opnameId: string;
    let opnameSlug: string;
    beforeEach(async () => {
        const opname = await createItemOpnameRow({ warehouseId: fx.source.id, pjId: pj.id, status: "PLANNED" });
        opnameId = opname.id;
        opnameSlug = opname.slug;
    });

    test.each([["start first", false], ["send first", true]] as const)("the send commits before the cutoff or sees the freeze (%s)", async (_name, sendFirst) => {
        const t = await ready(5);
        const send = () => transfers.send(t.slug, act(), MAKER);
        const start = () => countModule.start(opnameSlug, actorOf(pj), all);
        const holder = await holdWarehouseLock(fx.source.id);

        const { a: sentResult, b: started } = await orderedRace(holder, send, start, sendFirst);

        expect(started.ok).toBe(true);
        const header = await prisma.stockOpname.findUniqueOrThrow({ where: { id: opnameId } });
        expect(header.status).toBe("COUNTING");
        if (sendFirst) {
            expect(sentResult.ok).toBe(true);
            expect(await itemBalance(fx.itemFg.id, fx.source.id)).toEqual({ qty: 15, reserved: 0 });
            expect(await itemBalance(fx.itemFg.id, transit.id)).toEqual({ qty: 5, reserved: 0 });
            expect(await statusOf(t.slug)).toBe("IN_TRANSIT");
        } else {
            expect(sentResult).toMatchObject({ ok: false, error: FROZEN });
            expect(await itemBalance(fx.itemFg.id, fx.source.id)).toEqual({ qty: 20, reserved: 5 });
            expect(await itemBalance(fx.itemFg.id, transit.id)).toEqual({ qty: 0, reserved: 0 });
            expect(await statusOf(t.slug)).toBe("READY_TO_SEND");
        }
        // No item movement at the source Warehouse is later than the snapshot cutoff (BR8, BR58).
        const movements = await prisma.itemStockMovement.findMany({ where: { item_id: fx.itemFg.id, warehouse_id: fx.source.id } });
        for (const movement of movements) expect(movement.created_at.getTime()).toBeLessThanOrEqual(header.started_at!.getTime());
    });
});

describe("L381, BR86, AC162: 'Mulai hitung' against the receipt approval of a Retur under a held destination Warehouse lock", () => {
    let opnameId: string;
    let opnameSlug: string;
    beforeEach(async () => {
        await postOutletStock(tp.id, [{ itemId: fx.itemFg.id, condition: "RETURN", delta: 4 }]);
        const opname = await createItemOpnameRow({ warehouseId: fx.destination.id, pjId: pj.id, status: "PLANNED" });
        opnameId = opname.id;
        opnameSlug = opname.slug;
    });

    test.each([["start first", false], ["approval first", true]] as const)("the approval commits before the cutoff or sees the freeze (%s)", async (_name, approveFirst) => {
        const dispatched = await transfers.send((await retur(4)).slug, act(), OUTLET_ACTOR);
        const checked = await transfers.saveReceipt(dispatched.slug, { items: [{ line_id: lineId(dispatched), qty: 4 }], expected_version: dispatched.version, idempotency_key: key() }, DEST_USER);
        const receiptId = checked.receipts![0]!.id;
        const approve = () => transfers.approveReceipt(checked.slug, receiptId, act({ expected_version: checked.version }), APPROVER);
        const start = () => countModule.start(opnameSlug, actorOf(pj), all);
        const holder = await holdWarehouseLock(fx.destination.id);

        const { a: approved, b: started } = await orderedRace(holder, approve, start, approveFirst);

        expect(started.ok).toBe(true);
        const header = await prisma.stockOpname.findUniqueOrThrow({ where: { id: opnameId } });
        expect(header.status).toBe("COUNTING");
        if (approveFirst) {
            expect(approved.ok).toBe(true);
            expect(await itemBalance(fx.itemFg.id, fx.destination.id, "RETURN")).toEqual({ qty: 4, reserved: 0 });
        } else {
            expect(approved).toMatchObject({ ok: false, error: FROZEN });
            expect(await itemBalance(fx.itemFg.id, fx.destination.id, "RETURN")).toEqual({ qty: 0, reserved: 0 });
            expect(await itemBalance(fx.itemFg.id, transit.id, "RETURN")).toEqual({ qty: 4, reserved: 0 });
        }
        const movements = await prisma.itemStockMovement.findMany({ where: { item_id: fx.itemFg.id, warehouse_id: fx.destination.id } });
        for (const movement of movements) expect(movement.created_at.getTime()).toBeLessThanOrEqual(header.started_at!.getTime());
    });
});
