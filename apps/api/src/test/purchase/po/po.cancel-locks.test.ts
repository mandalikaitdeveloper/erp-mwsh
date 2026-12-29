import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";
import { waitUntil } from "../../fixtures/race.js";
import { cancelRemainderResponseForTest } from "../../fixtures/cancel-remainder.js";
import { amendNowForTest } from "../../fixtures/revision.js";
import { AppError } from "../../../lib/errors.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupCoverage } from "../../qc/incoming/incoming.coverage.fixture.js";
import { poItemFixture } from "./po-item.fixture.js";
import { cleanupItemQcPos, seedItemOrderedPo, type ItemQcPo } from "./po-item-qc.fixture.js";

// D9 T12 (N3, AB7, AB9, BR11, BR13): the cancel and the amend of one PO race on their first lock. Since Recommendation T32 the PO writers take
// the Supplier row `FOR UPDATE` before the PO row (flow.md → Lock order, item 4), so the first lock that they wait on is the Supplier row of the PO.
// Each test holds that Supplier row with a
// blocker transaction, starts the real requests (`PATCH .../cancel` and `PATCH .../amend` through `app.request`), and proves the
// order of the two waits from `pg_locks` and `pg_blocking_pids`, never from a sleep, before it releases the blocker. The loser
// reads the state that the winner committed, so it answers by its own check order and writes nothing.
// bun test --serial src/test/purchase/po/po.cancel-locks.test.ts

const PREFIX = "PCLK-";
const ACTOR = "po-cancel-locks@test.local";
const CLOSE_MESSAGE = "Sisa item {slug} masih tertahan Incoming yang belum diterima atau barang diterima yang belum dihitung QC. Selesaikan atau batalkan Incoming yang belum diterima, atau tunggu hitung QC.";
const fixture = poItemFixture(PREFIX);
let superToken = "";

type SeededLine = { po: ItemQcPo; woId: number; allocationId: string; itemSlug: string; itemId: string };

/** An ORDERED item PO of one line (100 at 1/1, no manual part) whose whole quantity is one allocation of 100. */
async function seedLine(): Promise<SeededLine> {
    const po = await seedItemOrderedPo([100]);
    await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { manual_qty: 0 } });
    const wo = await fixture.createWorkOrder(po.item_ids[0]!, 1, 2026, 1000);
    const allocation = await prisma.pOWorkOrderAllocation.create({
        data: { work_order_id: wo.id, po_item_id: po.po_item_ids[0]!, allocated_qty: 100, cancelled_qty: 0, cancelled_line_qty: 0, created_by: ACTOR },
    });
    return { po, woId: wo.id, allocationId: allocation.id, itemSlug: po.po_item_slugs[0]!, itemId: po.item_ids[0]! };
}

async function cleanup(): Promise<void> {
    // The Incoming rows of R4 sit on `PIQC-` POs; their allocations go first (Restrict FKs).
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { supplier: { code: { startsWith: "PIQC-S-" } } } } } });
    await cleanupCoverage();
    await cleanupItemQcPos();
    await fixture.cleanup();
    await cleanupUnitFixtures();
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

/** Every stored value that a cancel or an amend can change: the PO version and status, the line, and the allocation. */
async function storedState(line: SeededLine): Promise<unknown> {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: line.po.po_id }, select: { version: true, status: true } });
    const item = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: line.po.po_item_ids[0]! }, select: { ordered_qty: true, manual_qty: true, cancelled_qty: true } });
    const allocation = await prisma.pOWorkOrderAllocation.findUnique({ where: { id: line.allocationId }, select: { allocated_qty: true, cancelled_qty: true, cancelled_line_qty: true } });
    return JSON.parse(JSON.stringify({ po, item, allocation }));
}

const headers = () => ({ Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" });
/** A partial cancel of `qty` on the allocation (the body of the new dialog, marked `cancel_unit: "LINE"`). */
// T14 (BR23): the cancel endpoint stores a request, so the race of the cancel effect runs the core of the approve (N6 lock order).
const SYSTEM_ACTOR: RequestUser = { id: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], email: ACTOR, is_system: true };
const cancelRequest = async (line: SeededLine, expectedVersion: number, qty: number): Promise<Response> => cancelRemainderResponseForTest(line.po.po_slug, {
    expected_version: expectedVersion, reason: "Supplier kurang stok",
    cancellations: [{ item_slug: line.itemSlug, cancel_qty: qty, manual_cancel_qty: 0, cancel_unit: "LINE", allocation_cancellations: [{ work_order_id: line.woId, cancel_qty: qty }] }],
}, SYSTEM_ACTOR);
/** A close of the whole line: `cancel_qty` equals the open quantity and the split is empty (RA3). */
const closeRequest = async (line: SeededLine, expectedVersion: number, qty: number): Promise<Response> => cancelRemainderResponseForTest(line.po.po_slug, {
    expected_version: expectedVersion, reason: "Supplier tidak bisa kirim sisa",
    cancellations: [{ item_slug: line.itemSlug, cancel_qty: qty, manual_cancel_qty: 0, cancel_unit: "LINE", allocation_cancellations: [] }],
}, SYSTEM_ACTOR);
// T31 (BR21, N10): a quantity amend through the endpoint stores a waiting request, so the race of the amend effect runs the core of the
// approve with the same locks (N6): the Supplier row first, then the PO row. The answer has the shape of `error.handler.ts`.
const amendRequest = async (line: SeededLine, expectedVersion: number, orderedQty: number): Promise<Response> => {
    try {
        const result = await amendNowForTest(line.po.po_slug, {
            idempotency_key: crypto.randomUUID(), expected_version: expectedVersion, reason: "Kurangi qty", items: [{ item_slug: line.itemSlug, ordered_qty: orderedQty }],
        } as Parameters<typeof amendNowForTest>[1], SYSTEM_ACTOR, ACTOR);
        return Response.json({ data: result.data }, { status: 200 });
    } catch (error) {
        if (!(error instanceof AppError)) throw error;
        return Response.json({ code: error.code, message: error.message }, { status: error.statusCode });
    }
};

type Blocker = { pid: number; xid: string; release: (work?: (tx: Prisma.TransactionClient) => Promise<void>) => Promise<void> };

/**
 * Holds the Supplier row of the PO `FOR UPDATE` in a test transaction until `release()`; `release(work)` runs `work` in that transaction before the commit.
 * The writers take the Supplier row first (lock order item 4), so they wait on this row and hold no PO row while they wait.
 */
async function holdPurchaseOrderSupplier(poId: string): Promise<Blocker> {
    let resolveRelease!: (work: (tx: Prisma.TransactionClient) => Promise<void>) => void;
    const released = new Promise<(tx: Prisma.TransactionClient) => Promise<void>>((resolve) => { resolveRelease = resolve; });
    let resolveTaken!: (held: { pid: number; xid: string }) => void;
    const taken = new Promise<{ pid: number; xid: string }>((resolve) => { resolveTaken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT s.id FROM suppliers s JOIN purchase_orders po ON po.supplier_id = s.id WHERE po.id = ${poId} FOR UPDATE OF s`;
        const [row] = await tx.$queryRaw<Array<{ pid: number; xid: string }>>`
            SELECT pg_backend_pid() AS pid, transactionid::text AS xid FROM pg_locks
            WHERE pid = pg_backend_pid() AND locktype = 'transactionid' AND mode = 'ExclusiveLock'`;
        resolveTaken(row!);
        await (await released)(tx);
    }, { timeout: 60_000, maxWait: 10_000 });
    // A failed lock must fail the test instead of hanging on `taken`.
    const held = await Promise.race([taken, holder.then(() => { throw new Error("the blocker transaction ended before it held the Supplier row"); })]);
    return { ...held, release: async (work = async () => undefined) => { resolveRelease(work); await holder; } };
}

type Waiter = { pid: number; locktype: string; blocked_by: number[] };
/**
 * The backends of this database that wait for a lock of the Supplier row of the PO now: the first waiter waits on the transaction id of the
 * holder, every later one on the `tuple` lock of the row that the first waiter holds. A waiter on another lock does not count.
 */
async function supplierRowWaiters(blocker: Blocker): Promise<Waiter[]> {
    return prisma.$queryRaw<Waiter[]>`
        SELECT l.pid, l.locktype, pg_blocking_pids(l.pid) AS blocked_by
        FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
        WHERE NOT l.granted AND a.datname = current_database() AND l.pid <> ${blocker.pid}
          AND ((l.locktype = 'tuple' AND l.relation = 'suppliers'::regclass)
            OR (l.locktype = 'transactionid' AND l.transactionid::text = ${blocker.xid})
            -- N6 step 2: the unit lock (an advisory lock) comes before the Supplier row, so the second writer waits on the first writer there.
            OR l.locktype = 'advisory')`;
}

/**
 * The two-waiter proof (N3, P1-R3-F4): after `first` starts, one backend W1 waits and is blocked by the holder; after `second`
 * starts, a second backend W2 ≠ W1 waits on the Supplier row and is blocked by W1 or the holder. Only then the blocker is released.
 */
async function raceOnPurchaseOrder<A, B>(
    line: SeededLine,
    first: () => Promise<A>,
    second: () => Promise<B>,
    releaseWork?: (tx: Prisma.TransactionClient) => Promise<void>,
): Promise<{ first: A; second: B }> {
    const blocker = await holdPurchaseOrderSupplier(line.po.po_id);
    let firstResult: Promise<A> | undefined;
    let secondResult: Promise<B> | undefined;
    try {
        firstResult = first();
        let w1 = 0;
        await waitUntil(async () => {
            const found = (await supplierRowWaiters(blocker)).find((waiter) => waiter.blocked_by.includes(blocker.pid));
            w1 = found?.pid ?? 0;
            return found !== undefined;
        }, "the first writer waiting on the Supplier row");
        secondResult = second();
        await waitUntil(async () => (await supplierRowWaiters(blocker)).some((waiter) => waiter.pid !== w1 && (waiter.blocked_by.includes(w1) || waiter.blocked_by.includes(blocker.pid))),
            "the second writer waiting behind the first (the unit lock of step 2, or the Supplier row of step 3)");
    } finally {
        await blocker.release(releaseWork);
    }
    return { first: await firstResult!, second: await secondResult! };
}

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: ACTOR });
});
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

describe("AB7: a cancel and an amend of one PO with the same expected_version (held PO lock, two proven waiters)", () => {
    test("R1: the cancel runs first and the PO stays ORDERED: the cancel commits, the amend answers 409 and writes nothing", async () => {
        const line = await seedLine();

        const result = await raceOnPurchaseOrder(line, () => cancelRequest(line, 1, 10), () => amendRequest(line, 1, 90));

        expect(result.first.status).toBe(200);
        expect(result.second.status).toBe(409);
        // Only the cancel wrote: the line ordered 100, cancelled 10, the allocation (10 in the line unit, 10 in the item unit), the version 2.
        expect(await storedState(line)).toEqual({
            po: { version: 2, status: "ORDERED" },
            item: { ordered_qty: "100", manual_qty: "0", cancelled_qty: "10" },
            allocation: { allocated_qty: "100", cancelled_qty: "10", cancelled_line_qty: "10" },
        });
    });

    test("R2: the cancel runs first and ends the PO CANCELLED: the amend answers 422 (its status check runs first) and writes nothing", async () => {
        const line = await seedLine();

        const result = await raceOnPurchaseOrder(line, () => closeRequest(line, 1, 100), () => amendRequest(line, 1, 90));

        expect(result.first.status).toBe(200);
        expect(result.second.status).toBe(422);
        expect(await storedState(line)).toEqual({
            po: { version: 2, status: "CANCELLED" },
            item: { ordered_qty: "100", manual_qty: "0", cancelled_qty: "100" },
            allocation: { allocated_qty: "100", cancelled_qty: "100", cancelled_line_qty: "100" },
        });
    });

    test("R3: the amend runs first: the amend commits, the cancel answers 409 and writes nothing", async () => {
        const line = await seedLine();

        const result = await raceOnPurchaseOrder(line, () => amendRequest(line, 1, 90), () => cancelRequest(line, 1, 10));

        expect(result.first.status).toBe(200);
        expect(result.second.status).toBe(409);
        // AB7 (B1-R1-F4): the losing cancel names the stale version, not another conflict.
        expect(((await result.second.json()) as { code: string }).code).toBe("STALE_PURCHASE_ORDER_VERSION");
        // Only the amend wrote: the line and its allocation are 90, nothing is cancelled, the version 2.
        expect(await storedState(line)).toEqual({
            po: { version: 2, status: "ORDERED" },
            item: { ordered_qty: "90", manual_qty: "0", cancelled_qty: "0" },
            allocation: { allocated_qty: "90", cancelled_qty: "0", cancelled_line_qty: "0" },
        });
    });
});

describe("AB9, BR13: an Incoming that commits while the close waits on the PO lock", () => {
    test("R4: the close of 100 waits on the Supplier row; the blocker transaction inserts an active Incoming of 60 and commits; the close reads room 40 after the lock, answers 422, and writes nothing", async () => {
        const line = await seedLine();
        const itemLine = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: line.po.po_item_ids[0]! }, select: { item_id: true, item_type: true } });
        const before = await storedState(line);
        const tag = crypto.randomUUID().slice(0, 8);
        // The insert runs inside the blocker transaction: an insert from a third connection would wait on the FK check of `qc_incomings.po_id`.
        // It leaves the PO version unchanged; the commit releases the Supplier row (N3, R4).
        const insertIncoming = async (tx: Prisma.TransactionClient): Promise<void> => {
            const incoming = await tx.qCIncoming.create({ data: {
                slug: `pclk-in-${tag}`, incoming_number: `QCI-PCLK-${tag}`.slice(0, 30), po_id: line.po.po_id, qc_warehouse_id: line.po.qc_warehouse_id, destination_warehouse_id: null,
                coverage_rule: "COUNT", delivery_note_number: `SJ-${tag}`, delivery_note_date: new Date(), status: "AWAITING_RECEIPT", received_on: null, receipt_id: null,
                created_by: ACTOR, created_by_id: "po-cancel-locks",
            } });
            await tx.qCIncomingItem.create({ data: {
                slug: `pclk-in-item-${tag}`, incoming_id: incoming.id, po_id: line.po.po_id, po_item_id: line.po.po_item_ids[0]!, item_id: itemLine.item_id, item_type: itemLine.item_type,
                delivery_note_qty: 60, allocated_qty: 60,
            } });
        };

        const blocker = await holdPurchaseOrderSupplier(line.po.po_id);
        let close: Promise<Response> | undefined;
        try {
            close = closeRequest(line, 1, 100);
            await waitUntil(async () => (await supplierRowWaiters(blocker)).some((waiter) => waiter.blocked_by.includes(blocker.pid)), "the close waiting on the Supplier row");
        } finally {
            await blocker.release(insertIncoming);
        }
        const refused = await close!;

        expect(refused.status).toBe(422);
        const body = (await refused.json()) as { message: string; details: unknown };
        const message = CLOSE_MESSAGE.replace("{slug}", line.itemSlug);
        expect(body.message).toBe(message);
        expect(body.details).toEqual([{ path: ["cancellations", 0, "cancel_qty"], message }]);
        expect(await storedState(line)).toEqual(before);
        expect(await prisma.qCIncoming.count({ where: { po_id: line.po.po_id, status: "AWAITING_RECEIPT" } })).toBe(1);
    });
});
