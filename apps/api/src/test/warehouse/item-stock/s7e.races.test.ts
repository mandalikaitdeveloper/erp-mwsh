import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as countModule from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import * as conditionService from "../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import * as outletReturnService from "../../../modules/application/warehouse/item-stock/outlet-return/outlet-return.service.js";
import * as disposalService from "../../../modules/application/warehouse/item-stock/disposal/disposal.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { holdLock, holdWarehouseLock, waitForLockWaiters } from "../../fixtures/race.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { transfers } from "../../fixtures/transfer-api.js";
import {
    TRF_PREFIX,
    actorOf as transferActorOf,
    cleanupTransferFixtures,
    itemBalance,
    seedItemStock,
    seedTransferFixture,
    type TransferFixture,
} from "../../fixtures/transfer.js";
import { PDF_BYTES, REJECT_ACTOR, REJECT_PREFIX, attachmentFile, cleanupRejects, newRejectFixture, rejectBody, type RejectFixture } from "./condition/condition.fixture.js";
import { CREATOR, APPROVER, IPM_PREFIX, addAttachment, cleanupDisposals, disposalBody, newDisposalFixture, type DisposalFixture } from "./disposal/disposal.fixture.js";
import { TEST_ACTOR as OUTLET_ACTOR, IOR_PREFIX, cleanupOutletReturns, newOutletReturnFixture, seedOutletReturn, type OutletReturnFixture } from "./outlet-return/outlet-return.fixture.js";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createItemOpnameRow, createPerson, type Person } from "../stock-opname/fixtures.js";

// S7e race and freeze tests (README BR8, BR72, AB33, AC140; flow.md → S7e, Lock order; L381, D12, D14, S11, T07, T08).
// Each race holds one lock in a test transaction, starts the calls, waits until the database shows them waiting, then
// releases the lock. The order is then fixed by the lock queue, not by timing. Each test ends with the invariant of its
// domain: no posting after the freeze cutoff, no reservation above the stock, one winner for one document.
// RED of this file comes from a mutation of the guard or the lock of each test; the report of the task records each one (L036, L009).

const all: WarehouseScope = { all: true };
const KEY_NOW = () => crypto.randomUUID();
type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
const settle = <T,>(promise: Promise<T>): Promise<Settled<T>> =>
    promise.then((value): Settled<T> => ({ ok: true, value }), (error: unknown): Settled<T> => ({ ok: false, error }));

/** Starts `first`, waits until it waits on the held lock, starts `second`, waits until both wait, then releases (see item-opname.races). */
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

// Waits until the database shows `count` lock waiters, or until the first call settled before it waited.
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

// Orders the two calls of a freeze race: the opname start first, or the write first (the lock queue decides the order).
async function freezeRace(warehouseId: string, write: () => Promise<unknown>, start: () => Promise<unknown>, writeFirst: boolean) {
    const holder = await holdWarehouseLock(warehouseId);
    const [a, b] = await raceUnderLock<unknown, unknown>(holder, writeFirst ? write : start, writeFirst ? start : write);
    return writeFirst ? { write: a, start: b } : { start: a, write: b };
}

// The GOOD or REJECT or RETURN quantity of one key at one Warehouse. A key without a row has 0.
async function qtyOf(itemId: string, slug: string, condition: "GOOD" | "RETURN" | "REJECT"): Promise<number> {
    const row = await prisma.itemStockBalance.findFirst({ where: { item_id: itemId, stock_condition: condition, warehouse: { slug } } });
    return row ? Number(row.qty) : 0;
}

// No movement of the item is later than the snapshot cutoff: a posting after the start would miss the count (BR8, BR58).
async function expectNoPostingAfterCutoff(itemId: string, startedAt: Date | null): Promise<void> {
    expect(startedAt).not.toBeNull();
    const movements = await prisma.itemStockMovement.findMany({ where: { item_id: itemId } });
    for (const movement of movements) expect(movement.created_at.getTime()).toBeLessThanOrEqual(startedAt!.getTime());
}

let pj: Person;
beforeEach(async () => {
    await cleanupRbacFixtures("s7e");
    pj = await createPerson("s7e", "pj", ["warehouse:read", PERM.read, PERM.write]);
});
afterEach(async () => {
    await cleanupRbacFixtures("s7e");
});

// The S7e write paths post into one FG Warehouse, so the same spy keeps the S3 calls of the upload race off the network.
const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(() => {
    putSpy.mockRestore();
    deleteSpy.mockRestore();
});

// 1. Held-lock freeze, one describe per write path with the freeze gate (L381, BR8, BR73, AC140).
describe("L381, BR8, AC140: 'Mulai hitung' against a condition move under a held Warehouse lock", () => {
    let fixture: RejectFixture;
    let opnameId: string;
    let opnameSlug: string;
    beforeEach(async () => {
        await cleanupOpnames(REJECT_PREFIX);
        fixture = await newRejectFixture();
        const opname = await createItemOpnameRow({ warehouseId: fixture.gfgId, pjId: pj.id, status: "PLANNED" });
        opnameId = opname.id;
        opnameSlug = opname.slug;
    });
    afterEach(async () => {
        await cleanupOpnames(REJECT_PREFIX);
    });
    afterAll(async () => {
        await cleanupOpnames(REJECT_PREFIX);
        await cleanupRejects();
    });

    test.each([["start first", false], ["move first", true]] as const)("the move commits before the cutoff or sees the freeze (%s)", async (_order, writeFirst) => {
        const move = () => conditionService.create(rejectBody(fixture, { qty: 4, from_condition: "GOOD", to_condition: "REJECT" }), REJECT_ACTOR);
        const start = () => countModule.start(opnameSlug, actorOf(pj), all);

        const { start: started, write: moved } = await freezeRace(fixture.gfgId, move, start, writeFirst);

        expect(started.ok).toBe(true);
        const header = await prisma.stockOpname.findUniqueOrThrow({ where: { id: opnameId } });
        expect(header.status).toBe("COUNTING");
        if (writeFirst) {
            expect(moved.ok).toBe(true);
            expect(await qtyOf(fixture.fgId, "irj-gfg-sby", "GOOD")).toBe(6);
            expect(await qtyOf(fixture.fgId, "irj-gfg-sby", "REJECT")).toBe(4);
        } else {
            expect(moved).toMatchObject({ ok: false, error: { statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" } });
            expect(await qtyOf(fixture.fgId, "irj-gfg-sby", "GOOD")).toBe(10);
            expect(await qtyOf(fixture.fgId, "irj-gfg-sby", "REJECT")).toBe(0);
        }
        await expectNoPostingAfterCutoff(fixture.fgId, header.started_at);
    });
});

// S7f (BR83): the receipt create path is retired, so the gated write path of this race is the receipt reversal of an old document.
describe("L381, BR73, AC140: 'Mulai hitung' against an outlet return receipt reversal under a held Warehouse lock", () => {
    let fixture: OutletReturnFixture;
    let opnameId: string;
    let opnameSlug: string;
    beforeEach(async () => {
        await cleanupOpnames(IOR_PREFIX);
        fixture = await newOutletReturnFixture();
        const opname = await createItemOpnameRow({ warehouseId: fixture.gfgId, pjId: pj.id, status: "PLANNED" });
        opnameId = opname.id;
        opnameSlug = opname.slug;
    });
    afterEach(async () => {
        await cleanupOpnames(IOR_PREFIX);
    });
    afterAll(async () => {
        await cleanupOpnames(IOR_PREFIX);
        await cleanupOutletReturns();
    });

    test.each([["start first", false], ["reversal first", true]] as const)("the reversal commits before the cutoff or sees the freeze (%s)", async (_order, writeFirst) => {
        const { document } = await seedOutletReturn(fixture);
        const reverseBody = { expected_version: 1, reason: "Salah input", idempotency_key: KEY_NOW() };
        const receive = () => outletReturnService.reverse(document.slug, reverseBody, OUTLET_ACTOR);
        const start = () => countModule.start(opnameSlug, actorOf(pj), all);

        const { start: started, write: received } = await freezeRace(fixture.gfgId, receive, start, writeFirst);

        expect(started.ok).toBe(true);
        const header = await prisma.stockOpname.findUniqueOrThrow({ where: { id: opnameId } });
        expect(header.status).toBe("COUNTING");
        if (writeFirst) {
            expect(received.ok).toBe(true);
            expect(await qtyOf(fixture.fgId, "ior-gfg-sby", "RETURN")).toBe(0);
        } else {
            expect(received).toMatchObject({ ok: false, error: { statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" } });
            expect(await qtyOf(fixture.fgId, "ior-gfg-sby", "RETURN")).toBe(2);
        }
        expect(await qtyOf(fixture.fgId, "ior-gfg-sby", "GOOD")).toBe(10);
        await expectNoPostingAfterCutoff(fixture.fgId, header.started_at);
    });
});

describe("L381, BR70, BR73, AC140: 'Mulai hitung' against a disposal approval under a held Warehouse lock", () => {
    let fixture: DisposalFixture;
    let disposalSlug: string;
    let opnameId: string;
    let opnameSlug: string;
    beforeEach(async () => {
        await cleanupOpnames(IPM_PREFIX);
        fixture = await newDisposalFixture();
        const { document } = await disposalService.create(disposalBody(fixture), CREATOR);
        disposalSlug = document.slug;
        await addAttachment(document.slug);
        const opname = await createItemOpnameRow({ warehouseId: fixture.gfgId, pjId: pj.id, status: "PLANNED" });
        opnameId = opname.id;
        opnameSlug = opname.slug;
    });
    afterEach(async () => {
        await cleanupOpnames(IPM_PREFIX);
    });
    afterAll(async () => {
        await cleanupOpnames(IPM_PREFIX);
        await cleanupDisposals();
    });

    test.each([["start first", false], ["approve first", true]] as const)("the approval commits before the cutoff or sees the freeze (%s)", async (_order, writeFirst) => {
        const approve = () => disposalService.approve(disposalSlug, { expected_version: 1 }, APPROVER);
        const start = () => countModule.start(opnameSlug, actorOf(pj), all);

        const { start: started, write: approved } = await freezeRace(fixture.gfgId, approve, start, writeFirst);

        expect(started.ok).toBe(true);
        const header = await prisma.stockOpname.findUniqueOrThrow({ where: { id: opnameId } });
        expect(header.status).toBe("COUNTING");
        const document = await prisma.itemStockDisposal.findUniqueOrThrow({ where: { slug: disposalSlug } });
        if (writeFirst) {
            expect(approved.ok).toBe(true);
            expect(document.status).toBe("APPROVED");
            expect(await qtyOf(fixture.fgId, "ipm-gfg-sby", "REJECT")).toBe(1);
        } else {
            expect(approved).toMatchObject({ ok: false, error: { statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" } });
            expect(document.status).toBe("WAITING_APPROVAL");
            expect(document.version).toBe(1);
            expect(await qtyOf(fixture.fgId, "ipm-gfg-sby", "REJECT")).toBe(5);
        }
        await expectNoPostingAfterCutoff(fixture.fgId, header.started_at);
    });
});

// 2. AB33, BR72: the reservation of REJECT never exceeds the stock, in three parallel writes of one Warehouse.
describe("AB33, BR72: two disposals and a transfer draft take the same REJECT 5 in parallel", () => {
    let fx: TransferFixture;
    const sby = () => fx.fgWarehouses.source;
    const maker = transferActorOf("eeeeeeee-0000-0000-0000-0000000013a1", "s7e-t13-maker@test.local");

    const dispose = (qty: number) => disposalService.create({
        location_slug: sby().slug,
        occurred_on: "2026-12-01",
        reason: "Barang rusak",
        lines: [{ item_id: fx.itemFg.id, qty }],
        idempotency_key: KEY_NOW(),
    }, CREATOR);
    const draft = (qty: number) => transfers.create({
        entity_type: "FG",
        source_warehouse_slug: sby().slug,
        destination_warehouse_slug: fx.fgWarehouses.destination.slug,
        items: [{ item_id: fx.itemFg.id, qty, stock_condition: "REJECT" }],
        idempotency_key: KEY_NOW(),
    }, maker);

    const cleanupTransferDisposals = async () => {
        const inWarehouse = { warehouse: { slug: { startsWith: TRF_PREFIX } } };
        await prisma.itemStockDocumentAttachment.deleteMany({ where: { disposal: inWarehouse } });
        await prisma.itemStockMovement.deleteMany({ where: { disposal_id: { not: null }, ...inWarehouse } });
        await prisma.itemStockDisposalLine.deleteMany({ where: { disposal: inWarehouse } });
        await prisma.itemStockDisposal.deleteMany({ where: inWarehouse });
    };

    beforeEach(async () => {
        await cleanupTransferDisposals();
        await cleanupTransferFixtures();
        await resetTransferPolicy();
        fx = await seedTransferFixture();
        await ensureSystemWarehouse();
        await seedItemStock(fx.itemFg, "FG", sby().id, 5, "REJECT");
    });
    afterEach(async () => {
        await cleanupTransferDisposals();
        await cleanupTransferFixtures();
        await resetTransferPolicy();
    });

    test("one of the three takes the REJECT 5 and the two others answer 400 STOCK_INSUFFICIENT: REJECT Dipesan is 3, never above 5", async () => {
        const holder = await holdWarehouseLock(sby().id);
        let calls: Array<Promise<Settled<unknown>>> = [];
        try {
            calls = [settle(dispose(3)), settle(dispose(3)), settle(draft(3))];
            await waitForLockWaiters(3);
        } finally {
            await holder.release();
        }
        const outcomes = await Promise.all(calls);

        expect(outcomes.filter((outcome) => outcome.ok)).toHaveLength(1);
        for (const outcome of outcomes.filter((entry) => !entry.ok)) {
            expect(outcome).toMatchObject({ ok: false, error: { statusCode: 400, code: "STOCK_INSUFFICIENT" } });
        }
        const balance = await itemBalance(fx.itemFg.id, sby().id, "REJECT");
        expect(balance).toEqual({ qty: 5, reserved: 3 });
        expect(balance.reserved).toBeLessThanOrEqual(balance.qty);
        expect(balance.qty - balance.reserved).toBeGreaterThanOrEqual(0);
    });
});

// 3. Approve versus upload versus cancel on one waiting disposal (AC134, AC135, AC136; flow.md → Disposal lifecycle).
describe("AC134, AC136: approve, cancel, and upload race on one waiting disposal", () => {
    let fixture: DisposalFixture;
    let disposalSlug: string;
    beforeEach(async () => {
        fixture = await newDisposalFixture();
        const { document } = await disposalService.create(disposalBody(fixture), CREATOR);
        disposalSlug = document.slug;
        await addAttachment(document.slug);
    });
    afterAll(async () => {
        await cleanupDisposals();
    });

    const upload = () => disposalService.uploadAttachment(
        disposalSlug,
        { title: "Berita acara kedua", idempotency_key: KEY_NOW() },
        attachmentFile("surat.pdf", PDF_BYTES),
        CREATOR,
    );

    test("exactly one of approve or cancel wins, the version moves once, and the upload is refused after the winner", async () => {
        const holder = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM item_stock_disposals WHERE slug = ${disposalSlug} FOR UPDATE`;
        });
        const approveCall = settle(disposalService.approve(disposalSlug, { expected_version: 1 }, APPROVER));
        const cancelCall = settle(disposalService.cancel(disposalSlug, { expected_version: 1, reason: "Batal uji" }, CREATOR));
        const uploadCall = settle(upload());
        try {
            await waitForLockWaiters(3);
        } finally {
            await holder.release();
        }
        const [approved, cancelled, uploaded] = await Promise.all([approveCall, cancelCall, uploadCall]);

        expect(Number(approved.ok) + Number(cancelled.ok)).toBe(1);
        const loser = approved.ok ? cancelled : approved;
        expect(loser).toMatchObject({ ok: false, error: { statusCode: 409 } });
        const row = await prisma.itemStockDisposal.findUniqueOrThrow({ where: { slug: disposalSlug } });
        expect(row.version).toBe(2);
        expect(row.status).toBe(approved.ok ? "APPROVED" : "CANCELLED");
        expect(await qtyOf(fixture.fgId, "ipm-gfg-sby", "REJECT")).toBe(approved.ok ? 1 : 5);
        const line = await prisma.itemStockDisposalLine.findFirstOrThrow({ where: { disposal_id: row.id } });
        expect(Number(line.reserved_qty)).toBe(0);
        // No attachment is written after the winner: an upload that waited behind the winner is refused (AC135).
        const decidedAt = row.approved_at ?? row.cancelled_at;
        expect(decidedAt).not.toBeNull();
        expect(await prisma.itemStockDocumentAttachment.count({ where: { disposal_id: row.id, created_at: { gt: decidedAt! } } })).toBe(0);
        if (uploaded.ok) {
            expect(await prisma.itemStockDocumentAttachment.count({ where: { disposal_id: row.id } })).toBe(2);
        } else {
            expect(uploaded).toMatchObject({ ok: false, error: { statusCode: 409, code: "DISPOSAL_STATUS" } });
            expect(await prisma.itemStockDocumentAttachment.count({ where: { disposal_id: row.id } })).toBe(1);
        }
    });

    test("an upload after the approval is refused with 409 DISPOSAL_STATUS and adds no attachment", async () => {
        await disposalService.approve(disposalSlug, { expected_version: 1 }, APPROVER);

        await expect(upload()).rejects.toMatchObject({ statusCode: 409, code: "DISPOSAL_STATUS" });

        const row = await prisma.itemStockDisposal.findUniqueOrThrow({ where: { slug: disposalSlug } });
        expect(row).toMatchObject({ status: "APPROVED", version: 2 });
        expect(await prisma.itemStockDocumentAttachment.count({ where: { disposal_id: row.id } })).toBe(1);
    });
});
