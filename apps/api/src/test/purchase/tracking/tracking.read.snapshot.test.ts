import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import { Client } from "pg";
import { env } from "../../../config/env.js";
import prisma from "../../../config/prisma.js";
import { AppError } from "../../../lib/errors.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import {
    TRACKING_PERMS,
    TRACKING_READER,
    cleanupTracking,
    day,
    seedShipment,
    seedItemTrackingPo as seedTrackingPo,
    trackingActor,
    type TrackingPoCommon as TrackingPoFixture,
} from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.read.snapshot.test.ts
// Code review R1, service 1 and 6: one read snapshot per tracking read, and no invented audit event types.
//
// Separate connection: a second `pg` client (its own connection, not the Prisma pool) opens a transaction, takes an
// ACCESS EXCLUSIVE lock on the tracking tables, and applies a status, category, shipment and journal change without
// committing. The PO tables stay readable, so the service's scoped parent read runs against the old committed state
// and its first child read then waits on the lock. The test waits until that reader is observed blocked in
// pg_stat_activity, commits the change, and lets the read finish. A read that spans snapshots would now see the new
// state; a RepeatableRead snapshot taken at the parent read cannot.
const NOW = new Date("2026-01-12T05:00:00.000Z");

beforeEach(cleanupTracking);
afterEach(cleanupTracking);

const LOCAL_ONLY = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.localRead], "local-only");

const TRACKING_TABLES = "purchase_tracking_changes, purchase_tracking_shipment_items, purchase_tracking_shipments, purchase_tracking_productions";
// The supplier coverage statement reads the shipment items (Dikirim, receipt flow BR15) and is the first statement of the
// detail and list reads, so it is the first one the holder blocks. Its text starts with this CTE name.
const COVERAGE_READ = "coverage_scope";
// The list starts with the monitor statement of PU4 (tracking-monitor.shared.ts), not with the coverage statement.
const MONITOR_READ = "item_facts";

/**
 * How the actual reader is identified (code review R2 to R5).
 *
 * The reader is the backend of the exact transaction that the service opens for the read. A test-local wrapper around
 * the REAL `prisma.$transaction` (no module mock, production unchanged) does two things for the duration of one read:
 *
 *   - it counts every `$transaction` call synchronously at call time, so the number of reader transactions is known
 *     deterministically as soon as `read()` returned (a second reader cannot hide behind timing);
 *   - it runs `SELECT pg_backend_pid()` as the first statement INSIDE the callback it hands to Prisma, on the
 *     transaction's own connection, then runs the service's callback unchanged. The pid is therefore the pid of the
 *     reader's connection, not a guess from other sessions. The pid query only moves the start of the RepeatableRead
 *     snapshot to a statement that precedes the parent read, which is where the service's snapshot already begins.
 *
 * The wrapper is installed before `read()` and restored in `finally` (the captured original function is put back), so no
 * other test or the fixture cleanup ever sees it.
 */
type ReaderProbe = { started: number; pids: number[]; restore: () => void };

const instrumentReaderTransactions = (): ReaderProbe => {
    const client = prisma as unknown as { $transaction: (...args: unknown[]) => Promise<unknown> };
    const original = client.$transaction;
    const ownDescriptor = Object.getOwnPropertyDescriptor(prisma, "$transaction");
    const probe: ReaderProbe = {
        started: 0,
        pids: [],
        // The client does not expose `$transaction` as an own descriptor, so deleting the override would remove the
        // method itself. Restore puts the original descriptor back when there was one, else the original function.
        restore: () => {
            // The client is a composite proxy: its own-property descriptor carries no value, so put the original function back.
            Object.defineProperty(prisma, "$transaction", { configurable: true, writable: true, enumerable: ownDescriptor?.enumerable ?? true, value: original });
        },
    };
    const wrapped = (...args: unknown[]): Promise<unknown> => {
        const [work, options] = args;
        if (typeof work !== "function") return original.apply(prisma, args);
        probe.started += 1;
        return original.call(prisma, async (tx: Prisma.TransactionClient) => {
            const [row] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
            probe.pids.push(row!.pid);
            return (work as (client: Prisma.TransactionClient) => Promise<unknown>)(tx);
        }, options);
    };
    Object.defineProperty(prisma, "$transaction", { configurable: true, writable: true, value: wrapped });
    return probe;
};

type ReaderBackend = { blocked_by_holder: boolean; wait_event_type: string | null; query: string; state: string | null };

/** The state of one named backend of this database, as the holder's lock sees it. */
const readerBackend = async (holderPid: number, readerPid: number): Promise<ReaderBackend | undefined> => {
    const [row] = await prisma.$queryRaw<ReaderBackend[]>`
        SELECT ${holderPid}::int = ANY(pg_blocking_pids(pid)) AS blocked_by_holder, wait_event_type, query, state
        FROM pg_stat_activity WHERE datname = current_database() AND pid = ${readerPid}::int`;
    return row;
};

/** The statements of the late commit: PO cancelled, supplier moved to import, a new confirmed shipment and a journal row. */
const lateCommit = (po: TrackingPoFixture, extra: string[] = []): string[] => {
    // Ids carry the PO id prefix (columns are varchar(36)): one test can run two late commits, and a fixed id would collide on the second.
    const shipmentId = `late-shipment-${po.po_id.slice(0, 8)}`;
    return [
    `UPDATE purchase_orders SET status = 'CANCELLED' WHERE id = '${po.po_id}'`,
    `UPDATE suppliers SET source = 'IMPORT' WHERE id = (SELECT supplier_id FROM purchase_orders WHERE id = '${po.po_id}')`,
    `INSERT INTO purchase_tracking_shipments (id, slug, po_id, transport_method, shipped_on, eta_date, created_by, updated_by, updated_at)
        VALUES ('${shipmentId}', '${shipmentId}', '${po.po_id}', 'AIR', '2026-01-05', '2026-01-30', 'late@test.local', 'late@test.local', now())`,
    `INSERT INTO purchase_tracking_shipment_items (id, shipment_id, po_id, po_item_id, quantity, updated_at)
        VALUES ('late-item-${po.po_id.slice(0, 8)}', '${shipmentId}', '${po.po_id}', '${po.po_item_ids[0]}', 50, now())`,
    `INSERT INTO purchase_tracking_changes (id, po_id, target, target_id, operation, idempotency_key, request_hash, actor_id, created_by, after, response)
        VALUES (gen_random_uuid(), '${po.po_id}', 'SHIPMENT', '${shipmentId}', 'CREATE', gen_random_uuid(), '${"c".repeat(64)}', 'late-actor', 'late@test.local', '{}'::jsonb, '{}'::jsonb)`,
    ...extra,
    ];
};

/**
 * Runs `read` while a second connection holds the tracking tables. The reader is the backend whose pid the wrapper
 * captured inside the service's own transaction; the test waits until THAT pid is blocked by the holder on the
 * expected child query (`childTable` is the first child table the read touches), then commits the late change and
 * returns the read result. A read that opens any number of transactions other than one fails before it waits. The
 * wrapper is restored, the holder is rolled back and every started read is awaited in `finally`, so no failure leaves
 * a pending read or an open transaction behind for the fixture cleanup.
 */
const readAcrossLateCommit = async <T>(read: () => Promise<T>, statements: string[], childTable: string): Promise<T> => {
    const holder = new Client({ connectionString: env.DATABASE_URL });
    await holder.connect();
    const probe = instrumentReaderTransactions();
    let started: Promise<T> | undefined;
    try {
        await holder.query("BEGIN");
        const { rows: [self] } = await holder.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
        const holderPid = self!.pid;
        await holder.query(`LOCK TABLE ${TRACKING_TABLES} IN ACCESS EXCLUSIVE MODE`);
        for (const statement of statements) await holder.query(statement);

        started = read();

        // Deterministic: the wrapper counted every reader transaction synchronously while `read()` ran.
        if (probe.started !== 1) throw new Error(`expected exactly one reader transaction, the read started ${probe.started}`);

        // The reader's own connection reports its pid as the first statement of its transaction.
        let readerPid: number | undefined;
        for (let attempt = 0; attempt < 250 && readerPid === undefined; attempt += 1) {
            readerPid = probe.pids[0];
            if (readerPid === undefined) await Bun.sleep(20);
        }
        if (readerPid === undefined) throw new Error("the reader transaction never reported its backend pid");

        // That exact backend must now be waiting on the holder's lock while running the expected child query.
        let blocked: ReaderBackend | undefined;
        for (let attempt = 0; attempt < 250 && !blocked?.blocked_by_holder; attempt += 1) {
            blocked = await readerBackend(holderPid, readerPid);
            if (!blocked?.blocked_by_holder) await Bun.sleep(20);
        }
        if (!blocked?.blocked_by_holder) throw new Error(`reader backend ${readerPid} was never blocked by the holder: the seam did not engage`);
        if (blocked.wait_event_type !== "Lock" || !blocked.query.includes(childTable)) {
            throw new Error(`reader backend ${readerPid} is blocked by the holder but not on the expected ${childTable} read: ${blocked.query}`);
        }

        await holder.query("COMMIT");
        const result = await started;
        // The same backend resumed: it is no longer waiting on the holder, which has ended.
        const resumed = await readerBackend(holderPid, readerPid);
        if (resumed?.blocked_by_holder) throw new Error(`reader ${readerPid} is still blocked after the holder committed`);
        return result;
    } finally {
        probe.restore();
        // On any failure the holder rolls back, so every blocked read is released before cleanup; all are awaited.
        await holder.query("ROLLBACK").catch(() => undefined);
        await started?.catch(() => undefined);
        await holder.end();
    }
};

const seedLocalPoWithShipment = async () => {
    const po = await seedTrackingPo({ quantities: [100], category: "LOCAL" });
    const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-20"), items: [{ index: 0, qty: 10 }] });
    await prisma.purchaseTrackingChange.create({
        data: {
            po_id: po.po_id, target: "SHIPMENT", target_id: shipment.id, operation: "CREATE", idempotency_key: crypto.randomUUID(), request_hash: "d".repeat(64),
            actor_id: "first-actor", created_by: "first@test.local", after: {}, response: {},
        },
    });
    return { po, shipment };
};

describe("S1: parent, children, counts and coverage come from one snapshot", () => {
    test("detail ignores a status, category, shipment and journal commit that lands after the scoped parent read", async () => {
        const { po } = await seedLocalPoWithShipment();

        const detail = await readAcrossLateCommit(() => trackingService.detail(po.po_slug, LOCAL_ONLY, NOW), lateCommit(po), COVERAGE_READ);

        expect(detail.status).toBe("ORDERED");
        expect(detail.category).toBe("LOCAL");
        expect(detail.items[0]).toMatchObject({ shipped_qty: 10, remaining_to_ship_qty: 90 });
        expect(detail.totals[0]).toMatchObject({ shipped_qty: 10 });
        // The commit itself happened: a fresh read answers 404 for the local-only reader, the PO moved to import.
        await expect(trackingService.detail(po.po_slug, LOCAL_ONLY, NOW)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("the list keeps page rows, the filtered count and the totals on the snapshot", async () => {
        const { po } = await seedLocalPoWithShipment();

        // PU4: the first statement of the list is the monitor statement (rows and cards); its `item_facts` CTE is the first read of a locked table.
        const result = await readAcrossLateCommit(() => trackingService.list({ tab: "active", page: 1, take: 25 }, LOCAL_ONLY, NOW), lateCommit(po), MONITOR_READ);

        expect(result.total).toBe(1);
        expect(result.summary?.cards.open).toBe(1);
        expect(result.items[0]).toMatchObject({ slug: po.po_slug, status: "ORDERED" });
        expect(result.items[0]?.totals[0]).toMatchObject({ shipped_qty: 10 });
    });

    test("the shipment list keeps its rows and its count on the snapshot of the parent read", async () => {
        const { po } = await seedLocalPoWithShipment();

        const result = await readAcrossLateCommit(() => trackingService.listShipments(po.po_slug, { page: 1, take: 25 }, LOCAL_ONLY, NOW), lateCommit(po), "purchase_tracking_shipments");

        expect(result.total).toBe(1);
        expect(result.items).toHaveLength(1);
        expect(result.items[0]).toMatchObject({ is_shipped: true });
    });

    test("one shipment keeps the revision and dates of the snapshot", async () => {
        const { po, shipment } = await seedLocalPoWithShipment();
        const late = lateCommit(po, [`UPDATE purchase_tracking_shipments SET arrived_on = '2026-01-09', revision = revision + 1 WHERE id = '${shipment.id}'`]);

        const found = await readAcrossLateCommit(() => trackingService.getShipment(po.po_slug, shipment.slug, LOCAL_ONLY, NOW), late, "purchase_tracking_shipments");

        expect(found).toMatchObject({ revision: 1, arrived_on: null });
    });

    test("the change list keeps its rows and its count on the snapshot", async () => {
        const { po } = await seedLocalPoWithShipment();

        const page = await readAcrossLateCommit(() => trackingService.listChanges(po.po_slug, { page: 1, take: 25 }, LOCAL_ONLY), lateCommit(po), "purchase_tracking_changes");

        expect(page.total).toBe(1);
        expect(page.items.map((item) => item.actor_email)).toEqual(["first@test.local"]);
    });
});

describe("reader identification is exact and fails closed (code review R5)", () => {
    test("deterministic negative control: a read that opens two transactions is rejected before any waiting, and both reads are awaited", async () => {
        const { po } = await seedLocalPoWithShipment();
        let reads: Promise<unknown> | undefined;

        const failure = await readAcrossLateCommit(
            () => {
                // Both transactions are opened synchronously, so the wrapper counts exactly two at call time.
                // allSettled: the helper's `finally` waits for BOTH reads even if one of them rejects.
                reads = Promise.allSettled([trackingService.detail(po.po_slug, LOCAL_ONLY, NOW), trackingService.detail(po.po_slug, LOCAL_ONLY, NOW)]);
                return reads;
            },
            lateCommit(po),
            "purchase_tracking_shipment_items",
        ).then(() => null, (error: unknown) => error);

        expect(failure).toBeInstanceOf(Error);
        expect(String((failure as Error).message)).toBe("expected exactly one reader transaction, the read started 2");
        // Both started reads settled before the fixture cleanup: the holder was rolled back, so both completed.
        const settled = await reads;
        expect(settled).toMatchObject([{ status: "fulfilled" }, { status: "fulfilled" }]);
    });

    test("the wrapper is restored: the original Prisma $transaction is back and the reads that follow are untouched", async () => {
        const first = await seedLocalPoWithShipment();
        const second = await seedLocalPoWithShipment();
        const originalFn = prisma.$transaction;
        const stillWorks = async () => expect(await prisma.$transaction(async (tx) => tx.$queryRaw<Array<{ one: number }>>`SELECT 1 AS one`)).toEqual([{ one: 1 }]);

        await readAcrossLateCommit(() => trackingService.detail(first.po.po_slug, LOCAL_ONLY, NOW), lateCommit(first.po), COVERAGE_READ);
        expect(prisma.$transaction).toBe(originalFn);
        await stillWorks();

        // A read that fails the identification (two transactions) restores it too.
        let reads: Promise<unknown> | undefined;
        const failure = await readAcrossLateCommit(
            () => {
                reads = Promise.allSettled([trackingService.detail(second.po.po_slug, LOCAL_ONLY, NOW), trackingService.detail(second.po.po_slug, LOCAL_ONLY, NOW)]);
                return reads;
            },
            lateCommit(second.po),
            "purchase_tracking_shipment_items",
        ).then(() => null, (error: unknown) => error);
        // The intended fault first: the identification rejected the two-transaction read, not some other error.
        expect(failure).toBeInstanceOf(Error);
        expect((failure as Error).message).toBe("expected exactly one reader transaction, the read started 2");
        expect(await reads).toMatchObject([{ status: "fulfilled" }, { status: "fulfilled" }]);
        expect(prisma.$transaction).toBe(originalFn);
        await stillWorks();
    });
});

describe("S6: stored audit events are validated, never relabeled", () => {
    const insertChange = (po: TrackingPoFixture, target: string, operation: string) =>
        prisma.purchaseTrackingChange.create({
            data: {
                po_id: po.po_id, target, target_id: "t-1", operation, idempotency_key: crypto.randomUUID(), request_hash: "a".repeat(64),
                actor_id: "actor-1", created_by: "a@test.local", after: {}, response: {},
            },
        });

    // The CHECK constraints of the change journal reject an unknown target or operation value at write time
    // (migration test). Only an invalid pair of two valid values can still be stored.
    test("an invalid target and operation pair fails as an internal data error, not as a SHIPMENT or UPDATE", async () => {
        for (const [target, operation] of [["PRODUCTION", "CREATE"], ["SHIPMENT", "SET"]] as const) {
            const po = await seedTrackingPo({ quantities: [1] });
            await insertChange(po, target, operation);

            const failure = await trackingService.listChanges(po.po_slug, { page: 1, take: 10 }, TRACKING_READER).then(
                () => null,
                (error: unknown) => error,
            );

            expect([target, operation, failure instanceof Error]).toEqual([target, operation, true]);
            // A plain Error reaches the handler as a logged generic 500; an AppError would choose a status by hand.
            expect([target, operation, failure instanceof AppError]).toEqual([target, operation, false]);
        }
    });

    test("every valid pair is returned as stored", async () => {
        const po = await seedTrackingPo({ quantities: [1] });
        for (const [target, operation] of [["PRODUCTION", "SET"], ["SHIPMENT", "CREATE"], ["SHIPMENT", "UPDATE"]] as const) await insertChange(po, target, operation);

        const page = await trackingService.listChanges(po.po_slug, { page: 1, take: 10 }, TRACKING_READER);

        expect(page.items.map((item) => `${item.target}:${item.operation}`).sort()).toEqual(["PRODUCTION:SET", "SHIPMENT:CREATE", "SHIPMENT:UPDATE"]);
    });
});
