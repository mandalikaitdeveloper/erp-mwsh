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
 * How the actual reader is identified (code review R2 to R4).
 *
 * The service reads through the shared Prisma pool, so a reader cannot be tagged per call from test code: a per-call
 * `application_name` or SQL comment needs a production change, and mocking the Prisma module would leak across suites
 * that share this process. The reader is therefore identified by exclusion, under the exclusive test-store lease
 * (one runner per database and Redis index, tests run serially):
 *
 *   1. before the read starts, no backend of this database other than the holder and this monitor connection is in
 *      a statement or a transaction (every other backend is `idle`), so nothing else can be the reader;
 *   2. while the read runs, exactly one backend is blocked by the holder's pid, it runs the expected child query, and
 *      its transaction and statement began after the holder's transaction started;
 *   3. no other backend is working at that moment, so that backend is the one backend the read can be using;
 *   4. after the holder commits, the same pid leaves the blocked state and the read returns its snapshot result.
 *
 * Any extra working backend, a second blocked backend or a quiescence failure fails the test as ambiguous.
 */
type Backend = { pid: number; state: string | null; wait_event_type: string | null; blocked_by_holder: boolean; query: string; xact_start: Date | null; query_start: Date | null };

/** Every backend of this database except the monitor's own connection (the query runs on it) and the holder. */
const otherBackends = async (holderPid: number): Promise<Backend[]> =>
    prisma.$queryRaw<Backend[]>`
        SELECT pid, state, wait_event_type, ${holderPid}::int = ANY(pg_blocking_pids(pid)) AS blocked_by_holder,
               query, xact_start, query_start
        FROM pg_stat_activity
        WHERE datname = current_database() AND pid <> pg_backend_pid() AND pid <> ${holderPid}::int AND backend_type = 'client backend'`;

const working = (backends: Backend[]): Backend[] => backends.filter((backend) => backend.state !== "idle");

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
        // `now()` is the holder transaction's start: the reader must have started after it.
        const { rows: [self] } = await holder.query<{ pid: number; started_at: Date }>("SELECT pg_backend_pid() AS pid, now() AS started_at");
        const holderPid = self!.pid;
        await holder.query(`LOCK TABLE ${TRACKING_TABLES} IN ACCESS EXCLUSIVE MODE`);
        for (const statement of statements) await holder.query(statement);

        // 1. Quiescence: nothing but the holder may be working before the read starts.
        const busy = working(await otherBackends(holderPid));
        if (busy.length > 0) throw new Error(`the database is not quiescent before the read: ${busy.map((backend) => `${backend.pid}:${backend.state}`).join(", ")}`);

        started = read();

        // 2 and 3. Exactly one backend is blocked by the holder on the expected child query, started after the
        // holder, and nothing else is working: that backend is the reader. Fail on timeout or on ambiguity.
        let readerPid: number | undefined;
        for (let attempt = 0; attempt < 250 && readerPid === undefined; attempt += 1) {
            const backends = await otherBackends(holderPid);
            const blocked = backends.filter((backend) => backend.blocked_by_holder);
            if (blocked.length > 1) throw new Error(`${blocked.length} backends are blocked by the holder: the reader is ambiguous`);
            const [candidate] = blocked;
            if (candidate) {
                const reading = candidate.wait_event_type === "Lock" && candidate.query.includes(childTable)
                    && candidate.xact_start !== null && candidate.xact_start >= self!.started_at
                    && candidate.query_start !== null && candidate.query_start >= self!.started_at;
                if (!reading) throw new Error(`backend ${candidate.pid} is blocked by the holder but is not the expected ${childTable} read: ${candidate.query}`);
                const others = working(backends).filter((backend) => backend.pid !== candidate.pid);
                if (others.length > 0) throw new Error(`another backend is working beside the reader ${candidate.pid}: ${others.map((backend) => `${backend.pid}:${backend.state}`).join(", ")}`);
                readerPid = candidate.pid;
            } else {
                await Bun.sleep(20);
            }
        }
        if (readerPid === undefined) throw new Error(`no backend blocked by the holder was reading ${childTable}: the seam did not engage`);

        await holder.query("COMMIT");
        const result = await started;
        // 4. The same backend resumed: it is no longer waiting on a lock held by the holder (which has ended).
        const resumed = (await otherBackends(holderPid)).find((backend) => backend.pid === readerPid);
        if (resumed?.blocked_by_holder) throw new Error(`reader ${readerPid} is still blocked after the holder committed`);
        return result;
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

describe("reader identification fails closed (code review R4)", () => {
    test("two readers blocked by the holder are reported as ambiguous instead of passing on either", async () => {
        const { po } = await seedLocalPoWithShipment();

        const failure = await readAcrossLateCommit(
            () => Promise.all([trackingService.detail(po.po_slug, LOCAL_ONLY, NOW), trackingService.detail(po.po_slug, LOCAL_ONLY, NOW)]),
            lateCommit(po),
            "purchase_tracking_shipment_items",
        ).then(() => null, (error: unknown) => error);

        expect(failure).toBeInstanceOf(Error);
        expect(String((failure as Error).message)).toMatch(/ambiguous|beside the reader/);
    });

    test("a backend that is already working before the read starts is reported as not quiescent", async () => {
        const { po } = await seedLocalPoWithShipment();
        // A second connection stays in a transaction, which is a non-idle backend of this database.
        const bystander = new Client({ connectionString: env.DATABASE_URL });
        await bystander.connect();
        await bystander.query("BEGIN");
        try {
            const failure = await readAcrossLateCommit(() => trackingService.detail(po.po_slug, LOCAL_ONLY, NOW), lateCommit(po), "purchase_tracking_shipment_items")
                .then(() => null, (error: unknown) => error);

            expect(failure).toBeInstanceOf(Error);
            expect(String((failure as Error).message)).toContain("not quiescent");
        } finally {
            await bystander.query("ROLLBACK").catch(() => undefined);
            await bystander.end();
        }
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
