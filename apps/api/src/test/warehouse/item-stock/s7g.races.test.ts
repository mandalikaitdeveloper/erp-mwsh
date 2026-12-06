import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { changeItemStockReservations, lockItemStockItems, lockItemStockOutlets, postItemStockEntries } from "../../../lib/item-stock-ledger.js";
import { cancel, execute, getStatus, preview } from "../../../modules/application/warehouse/item-stock/outlet-sales/outlet-sales.service.js";
import { getItemStockSalesImportQueue } from "../../../modules/application/warehouse/item-stock/outlet-sales/queue/outlet-sales.queue.js";
import { processItemStockSalesImportJob, recordItemStockSalesImportFailure } from "../../../modules/application/warehouse/item-stock/outlet-sales/queue/outlet-sales.worker.js";
import { writeItemStockSalesImportStatus, writeItemStockSalesImportStatusUnlessDone } from "../../../modules/application/warehouse/item-stock/outlet-sales/outlet-sales-state.shared.js";
import { holdLock, lockWaiters } from "../../fixtures/race.js";
import { TEST_STAFF_ID } from "../../setup.js";
import {
    cleanupSalesImport,
    clearSalesImportRedis,
    codeOf,
    csvFile,
    postGoodAt,
    postSalesImportThroughWorker,
    SALES_OWNER,
    seedFgItems,
    seedOutlets,
} from "./outlet-sales/outlet-sales.fixture.js";

// S7g race tests (README BR90, BR92, BR93, AC171, AB39, AB41; flow.md → S7g Lock order; L381, D12, D14, J03, S11, T07, T08).
// A race either runs parallel calls and checks the invariant from the database, or holds one lock in a test transaction, starts the
// calls, waits until the database shows them waiting, then releases it. The lock queue then fixes the order, not the timing.
// One held-lock test per gated write path (L381): the execute (item lock, outlet lock), and the cancel (header lock, item lock).
// RED of this file comes from a mutation of the guard or the lock of each group; the task report records each one (L036, L009).

const P = "o7g-";
const SALES_DATE = "2026-12-05";
const ACTOR = { id: TEST_STAFF_ID, email: SALES_OWNER };
const code = (tag: string): string => codeOf(P, tag);
const ITEM = `${P}GOR-30`;

let outlets: Awaited<ReturnType<typeof seedOutlets>>;
let items: Record<string, string>;
const itemId = (): string => items["GOR-30"]!;

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
const settle = <T,>(promise: Promise<T>): Promise<Settled<T>> =>
    promise.then((value): Settled<T> => ({ ok: true, value }), (error: unknown): Settled<T> => ({ ok: false, error }));

// Waits until the database shows `count` lock waiters, or until a call settled before it waited.
async function waitUntilCount(count: number, settled: () => boolean): Promise<void> {
    for (let attempt = 0; attempt < 400; attempt += 1) {
        if (settled()) return;
        if ((await lockWaiters()) >= count) return;
        await Bun.sleep(25);
    }
    throw new Error(`waiting for ${count} lock waiter(s) timed out`);
}

/** Starts `first`, waits until it waits on the held lock, starts `second`, waits until both wait, then releases (as s7f.races.test.ts). */
async function raceUnderLock<A, B>(holder: { release: () => Promise<void> }, first: () => Promise<A>, second: () => Promise<B>): Promise<[Settled<A>, Settled<B>]> {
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

/** One call under a held lock: it starts, waits until the database shows it waiting, then the lock releases. */
async function callUnderLock<A>(holder: { release: () => Promise<void> }, call: () => Promise<A>): Promise<Settled<A>> {
    let done = false;
    const running = settle(call()).then((result) => { done = true; return result; });
    try {
        await waitUntilCount(1, () => done);
    } finally {
        await holder.release();
    }
    return running;
}

const previewOf = (lines: string[], owner = SALES_OWNER, date = SALES_DATE) =>
    preview(csvFile(["OUTLET,SKU,QTY", ...lines]), { sales_date: new Date(date), original_filename: "penjualan.csv" }, owner);
// One live preview per owner: an older preview stays only when its import has a status. A second preview of one user therefore comes
// after the execute service of the first, as a user who queues one file and then uploads the next (AC171).
const queuedOf = async (lines: string[]) => {
    const { import_id } = await previewOf(lines);
    await execute(import_id, SALES_OWNER);
    return import_id;
};
const jobOf = (importId: string) => ({ data: { import_id: importId, actor_email: SALES_OWNER } });
const runJob = (importId: string) => processItemStockSalesImportJob(jobOf(importId));

const balanceOf = async (outletId: string, condition: "GOOD" | "RETURN" = "GOOD") => {
    const row = await prisma.itemStockBalance.findFirst({ where: { outlet_id: outletId, item_id: itemId(), stock_condition: condition } });
    return { qty: Number(row?.qty ?? 0), reserved: Number(row?.reserved_qty ?? 0) };
};
const headers = () => prisma.itemStockSalesImport.count({ where: { outlets: { some: { outlet: { slug: { startsWith: P } } } } } });
const activeRows = (outletId: string) => prisma.itemStockSalesImportOutlet.count({ where: { outlet_id: outletId, is_active: true } });
const movementsOfImports = () => prisma.itemStockMovement.count({ where: { sales_import: { outlets: { some: { outlet: { slug: { startsWith: P } } } } } } });
const itemHolder = (ids: string[] = [itemId()]) => holdLock(async (tx) => { await lockItemStockItems(tx, ids); });
const body = (over: Record<string, unknown> = {}) => ({ reason: "Salah file", expected_version: 1, idempotency_key: randomUUID(), ...over });

beforeEach(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await getItemStockSalesImportQueue().obliterate({ force: true });
    await prisma.loggingActivity.deleteMany({ where: { email: SALES_OWNER } });
    outlets = await seedOutlets(P, ["tp", "gc"]);
    items = await seedFgItems(P, ["GOR-30"]);
    await postGoodAt(outlets.tp!.id, itemId(), 10);
    await postGoodAt(outlets.gc!.id, itemId(), 5);
});
afterAll(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await getItemStockSalesImportQueue().obliterate({ force: true });
    await prisma.loggingActivity.deleteMany({ where: { email: SALES_OWNER } });
});

describe("AC171, BR92: two executes of one outlet and sales date (S11, T07)", () => {
    test("two previews with OTL-TP rows execute at the same time: exactly one posts and the other fails with no movement", async () => {
        const first = await queuedOf([`${code("tp")},${ITEM},3`]);
        const second = await queuedOf([`${code("tp")},${ITEM},4`]);

        const results = await Promise.all([runJob(first), runJob(second)]);

        expect(results.map((result) => result.state).sort()).toEqual(["DONE", "FAILED"]);
        const winner = results[0]!.state === "DONE" ? first : second;
        const loser = winner === first ? second : first;
        expect(await headers()).toBe(1);
        expect(await prisma.itemStockSalesImport.count({ where: { id: winner } })).toBe(1);
        expect(await activeRows(outlets.tp!.id)).toBe(1);
        expect(await movementsOfImports()).toBe(1);
        expect(await prisma.itemStockMovement.count({ where: { posting_group_id: loser } })).toBe(0);
        expect((await balanceOf(outlets.tp!.id)).qty).toBe(winner === first ? 7 : 6);
        expect(await getStatus(loser, SALES_OWNER)).toMatchObject({ state: "FAILED", failed_reason: "SALES_IMPORT_DUPLICATE" });
    });

    test("L381: with the item lock held, both posts wait, and still exactly one posts (the header index decides)", async () => {
        const first = await queuedOf([`${code("tp")},${ITEM},3`]);
        const second = await queuedOf([`${code("tp")},${ITEM},4`]);
        const holder = await itemHolder();

        const [a, b] = await raceUnderLock(holder, () => runJob(first), () => runJob(second));

        expect(a).toMatchObject({ ok: true, value: { state: "DONE" } });
        expect(b).toMatchObject({ ok: true, value: { state: "FAILED" } });
        expect(await headers()).toBe(1);
        expect(await activeRows(outlets.tp!.id)).toBe(1);
        expect(await balanceOf(outlets.tp!.id)).toEqual({ qty: 7, reserved: 0 });
        expect(await getStatus(second, SALES_OWNER)).toMatchObject({ state: "FAILED", failed_reason: "SALES_IMPORT_DUPLICATE" });
    });

    test("two files of one sales date with other outlets only both post (BR92)", async () => {
        const first = await queuedOf([`${code("tp")},${ITEM},3`]);
        const second = await queuedOf([`${code("gc")},${ITEM},2`]);

        const results = await Promise.all([runJob(first), runJob(second)]);

        expect(results.map((result) => result.state)).toEqual(["DONE", "DONE"]);
        expect(await headers()).toBe(2);
        expect((await balanceOf(outlets.tp!.id)).qty).toBe(7);
        expect((await balanceOf(outlets.gc!.id)).qty).toBe(3);
    });
});

describe("AB39, BR90: a replayed execute posts once (J03, T08)", () => {
    test("six parallel executes of one import queue one job; the job posts once and its repeat after the commit answers DONE", async () => {
        const { import_id } = await previewOf([`${code("tp")},${ITEM},3`]);

        await Promise.all(Array.from({ length: 6 }, () => execute(import_id, SALES_OWNER)));
        const queued = (await getItemStockSalesImportQueue().getJobs(["waiting", "delayed", "active"])).map((job) => job.id);
        const first = await runJob(import_id);
        const repeat = await runJob(import_id);

        expect(queued).toEqual([import_id]);
        expect(first.state).toBe("DONE");
        expect(repeat).toEqual({ state: "DONE", slug: first.slug });
        expect(await headers()).toBe(1);
        expect(await movementsOfImports()).toBe(1);
        expect(await balanceOf(outlets.tp!.id)).toEqual({ qty: 7, reserved: 0 });
    });

    // A second run of one job at the same time happens only when BullMQ restarts a stalled job. The ledger and the header keys keep the
    // posting single, and every run ends DONE with the slug of the one posting: the loser of the header index finds its own import id and
    // replays DONE (flow.md → S7g Execute step 2), never FAILED SALES_IMPORT_DUPLICATE.
    test("three runs of the processor for one import at the same time post the sales once and all end DONE with one slug", async () => {
        const { import_id } = await previewOf([`${code("tp")},${ITEM},3`]);
        await execute(import_id, SALES_OWNER);

        const results = await Promise.all(Array.from({ length: 3 }, () => runJob(import_id)));

        const slug = (await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: import_id }, select: { slug: true } })).slug;
        expect(results).toEqual(Array.from({ length: 3 }, () => ({ state: "DONE", slug })));
        expect(await getStatus(import_id, SALES_OWNER)).toMatchObject({ state: "DONE", failed_reason: null, slug });
        expect(await headers()).toBe(1);
        expect(await movementsOfImports()).toBe(1);
        expect(await balanceOf(outlets.tp!.id)).toEqual({ qty: 7, reserved: 0 });
        expect(await activeRows(outlets.tp!.id)).toBe(1);
    });

    test("a failed-handler run after DONE never overwrites DONE", async () => {
        const { import_id } = await previewOf([`${code("tp")},${ITEM},3`]);
        await execute(import_id, SALES_OWNER);
        const first = await runJob(import_id);

        await recordItemStockSalesImportFailure({ ...jobOf(import_id), attemptsMade: 1, opts: { attempts: 1 } }, new Error("late"));

        expect(await getStatus(import_id, SALES_OWNER)).toMatchObject({ state: "DONE", slug: first.slug });
    });

    test("the guarded status write (FAILED or RUNNING) keeps a stored DONE and replaces any other state", async () => {
        const { import_id } = await previewOf([`${code("tp")},${ITEM},3`]);
        const failedStatus = { state: "FAILED" as const, failed_reason: "IMPORT_FAILED" as const, failed_rows: [], slug: null };
        await writeItemStockSalesImportStatus(import_id, SALES_OWNER, { state: "RUNNING", failed_reason: null, failed_rows: [], slug: null });
        expect(await writeItemStockSalesImportStatusUnlessDone(import_id, SALES_OWNER, failedStatus)).toBe(true);
        await writeItemStockSalesImportStatus(import_id, SALES_OWNER, { state: "DONE", failed_reason: null, failed_rows: [], slug: "ipo-x" });

        expect(await writeItemStockSalesImportStatusUnlessDone(import_id, SALES_OWNER, failedStatus)).toBe(false);
        expect(await writeItemStockSalesImportStatusUnlessDone(import_id, SALES_OWNER, { state: "RUNNING", failed_reason: null, failed_rows: [], slug: null })).toBe(false);

        expect(await getStatus(import_id, SALES_OWNER)).toMatchObject({ state: "DONE", slug: "ipo-x" });
    });
});

describe("L381, BR91, A34: the execute against a write on its stock keys (held item lock, held outlet lock)", () => {
    test("stock that a posting takes while the execute waits on the item lock: the execute fails whole with STOCK_INSUFFICIENT and names its row", async () => {
        const { import_id } = await previewOf([`${code("tp")},${ITEM},3`, `${code("gc")},${ITEM},2`]);
        await execute(import_id, SALES_OWNER);
        // The holder is a posting that has taken GOOD 9 from OTL-TP and has not committed (outlet FOR SHARE, then the item, as the ledger orders).
        const holder = await holdLock(async (tx) => {
            await lockItemStockOutlets(tx, [outlets.tp!.id]);
            await lockItemStockItems(tx, [itemId()]);
            await postItemStockEntries(
                tx,
                [{ item_id: itemId(), item_type: "FG", outlet_id: outlets.tp!.id, stock_condition: "GOOD", delta: -9 }],
                { posting_group_id: randomUUID(), actor: "other-posting@test.local", reason: "Penyesuaian uji" },
            );
        });

        const result = await callUnderLock(holder, () => runJob(import_id));

        expect(result).toMatchObject({ ok: true, value: { state: "FAILED" } });
        expect(await getStatus(import_id, SALES_OWNER)).toMatchObject({ state: "FAILED", failed_reason: "STOCK_INSUFFICIENT", failed_rows: [{ row_number: 2, outlet_code: code("tp") }] });
        expect(await headers()).toBe(0);
        expect(await balanceOf(outlets.tp!.id)).toEqual({ qty: 1, reserved: 0 });
        expect((await balanceOf(outlets.gc!.id)).qty).toBe(5);
        expect(await movementsOfImports()).toBe(0);
    });

    test("an outlet soft delete that holds the outlet row: the execute waits, then fails whole with STOCK_LOCATION_INVALID and posts nothing", async () => {
        const { import_id } = await previewOf([`${code("tp")},${ITEM},3`, `${code("gc")},${ITEM},2`]);
        await execute(import_id, SALES_OWNER);
        const holder = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${outlets.gc!.id} FOR UPDATE`;
            await tx.$executeRaw`UPDATE outlets SET deleted_at = now() WHERE id = ${outlets.gc!.id}`;
        });

        const result = await callUnderLock(holder, () => runJob(import_id));

        expect(result).toMatchObject({ ok: true, value: { state: "FAILED" } });
        expect(await getStatus(import_id, SALES_OWNER)).toMatchObject({ state: "FAILED", failed_reason: "STOCK_LOCATION_INVALID" });
        expect(await headers()).toBe(0);
        expect(await balanceOf(outlets.tp!.id)).toEqual({ qty: 10, reserved: 0 });
        expect(await movementsOfImports()).toBe(0);
    });
});

describe("AB41, BR93, D12, S11: parallel cancels of one import under the held header lock", () => {
    let posted: { importId: string; slug: string };
    beforeEach(async () => {
        posted = await postSalesImportThroughWorker([`${code("tp")},${ITEM},3`, `${code("gc")},${ITEM},2`], SALES_DATE);
    });
    const holdHeader = () => holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM item_stock_sales_imports WHERE id = ${posted.importId} FOR UPDATE`; });

    test("two cancels with different keys: one cancels, the other answers 409 SALES_IMPORT_CANCELLED, and GOOD returns once", async () => {
        const holder = await holdHeader();

        const [a, b] = await raceUnderLock(holder, () => cancel(posted.slug, body(), ACTOR), () => cancel(posted.slug, body(), ACTOR));

        expect(a.ok).toBe(true);
        expect(b).toMatchObject({ ok: false, error: { statusCode: 409, code: "SALES_IMPORT_CANCELLED" } });
        expect(await balanceOf(outlets.tp!.id)).toEqual({ qty: 10, reserved: 0 });
        expect(await balanceOf(outlets.gc!.id)).toEqual({ qty: 5, reserved: 0 });
        const header = await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: posted.importId } });
        expect(header).toMatchObject({ status: "CANCELLED", version: 2 });
        expect(await prisma.itemStockMovement.count({ where: { posting_group_id: header.cancel_posting_group_id! } })).toBe(2);
        expect(await activeRows(outlets.tp!.id)).toBe(0);
    });

    test("two cancels with one key: both answer the same cancel, one replayed, and the reverse posts once", async () => {
        const holder = await holdHeader();
        const sameKey = body();

        const [a, b] = await raceUnderLock(holder, () => cancel(posted.slug, sameKey, ACTOR), () => cancel(posted.slug, sameKey, ACTOR));

        expect(a).toMatchObject({ ok: true, value: { replayed: false } });
        expect(b).toMatchObject({ ok: true, value: { replayed: true } });
        expect(await balanceOf(outlets.tp!.id)).toEqual({ qty: 10, reserved: 0 });
        expect(await prisma.itemStockMovement.count({ where: { sales_import_id: posted.importId } })).toBe(4);
    });
});

describe("L381, BR93, BR72, AB41: a cancel against a Retur reservation of the RETURN it takes out (held item lock)", () => {
    let posted: { importId: string; slug: string };
    beforeEach(async () => {
        // A customer return of 4 puts RETURN 4 at OTL-TP (BR90); the cancel takes it out again.
        posted = await postSalesImportThroughWorker([`${code("tp")},${ITEM},-4`], SALES_DATE);
    });
    // The reservation of a Retur draft (BR78): the outlet FOR SHARE, the item FOR UPDATE, then `reserved_qty` of the RETURN key.
    const reserveReturn = (qty: number) => prisma.$transaction(async (tx) => {
        await lockItemStockOutlets(tx, [outlets.tp!.id]);
        await lockItemStockItems(tx, [itemId()]);
        await changeItemStockReservations(tx, [{ item_id: itemId(), item_type: "FG", outlet_id: outlets.tp!.id, stock_condition: "RETURN", reserve_delta: qty }]);
    }, { timeout: 30_000, maxWait: 10_000 });

    test.each([["cancel first", true], ["reservation first", false]] as const)("the RETURN is never both taken out and reserved (%s)", async (_name, cancelFirst) => {
        expect(await balanceOf(outlets.tp!.id, "RETURN")).toEqual({ qty: 4, reserved: 0 });
        const holder = await itemHolder();
        const doCancel = () => cancel(posted.slug, body(), ACTOR);
        const doReserve = () => reserveReturn(4);

        const [first, second] = cancelFirst
            ? await raceUnderLock(holder, doCancel, doReserve)
            : await raceUnderLock(holder, doReserve, doCancel);
        const cancelled = cancelFirst ? first : second;
        const reserved = cancelFirst ? second : first;

        const header = await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: posted.importId } });
        if (cancelFirst) {
            expect(cancelled.ok).toBe(true);
            expect(reserved).toMatchObject({ ok: false, error: { statusCode: 400, code: "STOCK_INSUFFICIENT" } });
            expect(header.status).toBe("CANCELLED");
            expect(await balanceOf(outlets.tp!.id, "RETURN")).toEqual({ qty: 0, reserved: 0 });
        } else {
            expect(reserved.ok).toBe(true);
            expect(cancelled).toMatchObject({ ok: false, error: { statusCode: 400, code: "STOCK_INSUFFICIENT" } });
            // The cancel is refused whole (BR93): the header stays POSTED and its outlet rows stay active.
            expect(header.status).toBe("POSTED");
            expect(await balanceOf(outlets.tp!.id, "RETURN")).toEqual({ qty: 4, reserved: 4 });
            expect(await activeRows(outlets.tp!.id)).toBe(1);
        }
    });
});
