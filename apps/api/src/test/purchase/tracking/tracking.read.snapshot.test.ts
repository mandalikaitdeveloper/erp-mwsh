import { afterEach, beforeEach, describe, expect, test } from "bun:test";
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
    seedTrackingPo,
    trackingActor,
    type TrackingPoFixture,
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

/**
 * Backends of this database that (a) the holder's pid blocks, (b) run the expected child query, and (c) began their
 * transaction and statement after the holder's transaction started. A reader of the same child table that was already
 * running before the holder, or a leftover of another test, cannot match (code review R2 and R3). The caller requires
 * exactly one match, so two possible readers fail the test as ambiguous instead of passing on the wrong one.
 */
const waitersBlockedByHolder = async (holderPid: number, holderStartedAt: Date, childTable: string): Promise<number> => {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database()
          AND pid <> ${holderPid}::int
          AND wait_event_type = 'Lock'
          AND ${holderPid}::int = ANY(pg_blocking_pids(pid))
          AND query LIKE ${`%${childTable}%`}
          AND xact_start >= ${holderStartedAt}::timestamptz
          AND query_start >= ${holderStartedAt}::timestamptz`;
    return row?.waiting ?? 0;
};

/** The statements of the late commit: PO cancelled, supplier moved to import, a new confirmed shipment and a journal row. */
const lateCommit = (po: TrackingPoFixture, extra: string[] = []): string[] => [
    `UPDATE purchase_orders SET status = 'CANCELLED' WHERE id = '${po.po_id}'`,
    `UPDATE suppliers SET source = 'IMPORT' WHERE id = (SELECT supplier_id FROM purchase_orders WHERE id = '${po.po_id}')`,
    `INSERT INTO purchase_tracking_shipments (id, slug, po_id, transport_method, shipped_on, eta_date, created_by, updated_by, updated_at)
        VALUES ('late-shipment', 'late-shipment', '${po.po_id}', 'AIR', '2026-01-05', '2026-01-30', 'late@test.local', 'late@test.local', now())`,
    `INSERT INTO purchase_tracking_shipment_items (id, shipment_id, po_id, po_item_id, quantity, updated_at)
        VALUES ('late-item', 'late-shipment', '${po.po_id}', '${po.po_item_ids[0]}', 50, now())`,
    `INSERT INTO purchase_tracking_changes (id, po_id, target, target_id, operation, idempotency_key, request_hash, actor_id, created_by, after, response)
        VALUES (gen_random_uuid(), '${po.po_id}', 'SHIPMENT', 'late-shipment', 'CREATE', gen_random_uuid(), '${"c".repeat(64)}', 'late-actor', 'late@test.local', '{}'::jsonb, '{}'::jsonb)`,
    ...extra,
];

/**
 * Runs `read` while a second connection holds the tracking tables, waits until a backend blocked by that holder's pid
 * is running the expected child query (`childTable` is the first child table the read touches), then commits the late
 * change and returns the read result. The holder never leaves a transaction open.
 */
const readAcrossLateCommit = async <T>(read: () => Promise<T>, statements: string[], childTable: string): Promise<T> => {
    const holder = new Client({ connectionString: env.DATABASE_URL });
    await holder.connect();
    let started: Promise<T> | undefined;
    try {
        await holder.query("BEGIN");
        // `now()` is the holder transaction's start: a matching reader must have started after it.
        const { rows: [self] } = await holder.query<{ pid: number; started_at: Date }>("SELECT pg_backend_pid() AS pid, now() AS started_at");
        await holder.query(`LOCK TABLE ${TRACKING_TABLES} IN ACCESS EXCLUSIVE MODE`);
        for (const statement of statements) await holder.query(statement);
        started = read();
        // Observe the exact waiter: blocked by this holder, on the expected child query, started after the holder.
        // Exactly one match is required; fail on timeout or on an ambiguous second reader.
        let matches = 0;
        for (let attempt = 0; attempt < 250 && matches === 0; attempt += 1) {
            matches = await waitersBlockedByHolder(self!.pid, self!.started_at, childTable);
            if (matches === 0) await Bun.sleep(20);
        }
        if (matches === 0) throw new Error(`no backend blocked by the holder was reading ${childTable}: the seam did not engage`);
        if (matches > 1) throw new Error(`${matches} backends blocked by the holder were reading ${childTable}: the waiter is ambiguous`);
        await holder.query("COMMIT");
        return await started;
    } finally {
        // On any failure the holder rolls back, so the blocked read is released before cleanup; both are awaited.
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

        const detail = await readAcrossLateCommit(() => trackingService.detail(po.po_slug, LOCAL_ONLY, NOW), lateCommit(po), "purchase_tracking_shipment_items");

        expect(detail.status).toBe("ORDERED");
        expect(detail.category).toBe("LOCAL");
        expect(detail.items[0]).toMatchObject({ shipped_qty: 10, remaining_to_ship_qty: 90 });
        expect(detail.totals[0]).toMatchObject({ shipped_qty: 10 });
        // The commit itself happened: a fresh read answers 404 for the local-only reader, the PO moved to import.
        await expect(trackingService.detail(po.po_slug, LOCAL_ONLY, NOW)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("the list keeps page rows, the filtered count and the totals on the snapshot", async () => {
        const { po } = await seedLocalPoWithShipment();

        const result = await readAcrossLateCommit(() => trackingService.list({ tab: "active", page: 1, take: 25 }, LOCAL_ONLY, NOW), lateCommit(po), "purchase_tracking_shipment_items");

        expect(result.total).toBe(1);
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

describe("S6: stored audit events are validated, never relabeled", () => {
    const insertChange = (po: TrackingPoFixture, target: string, operation: string) =>
        prisma.purchaseTrackingChange.create({
            data: {
                po_id: po.po_id, target, target_id: "t-1", operation, idempotency_key: crypto.randomUUID(), request_hash: "a".repeat(64),
                actor_id: "actor-1", created_by: "a@test.local", after: {}, response: {},
            },
        });

    test("an unknown target or operation fails as an internal data error, not as a SHIPMENT or UPDATE", async () => {
        for (const [target, operation] of [["OTHER", "UPDATE"], ["SHIPMENT", "DELETE"], ["PRODUCTION", "CREATE"], ["SHIPMENT", "SET"]] as const) {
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
