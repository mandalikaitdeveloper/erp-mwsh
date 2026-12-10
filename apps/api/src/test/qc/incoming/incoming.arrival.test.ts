import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { cleanupTracking, day, seedShipment, seedTrackingPo, trackingActor, type TrackingPoFixture } from "../../purchase/tracking/tracking.fixture.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { arrivalFiles, jakartaDate, SYSTEM_ACTOR } from "./incoming.fixture.js";

// bun test --serial src/test/qc/incoming/incoming.arrival.test.ts
// Receipt flow T4: AB5 (the old create path is refused), a QC cancel of an arrival incoming reopens the shipment,
// and T07 (a QC cancel racing a second arrival, held PO lock).
const BASE = "/api/app/qc/incoming";
const QC_WAREHOUSE_PREFIX = "qc-arr-wh-";
const ARRIVER = trackingActor(
    [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.trackingWrite, PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReceive, PERMISSIONS.qc.incomingCreate],
    "qc-arriver",
);
const LOCAL_PURCHASE = [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReceive, PERMISSIONS.purchase.localReverse];
let creatorToken = "";

beforeAll(async () => {
    creatorToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCreate, ...LOCAL_PURCHASE], is_system: false, email: "staff@test.local",
    });
});

const cleanup = async () => {
    await cleanupTracking();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: QC_WAREHOUSE_PREFIX } } });
};
beforeEach(cleanup);
afterEach(cleanup);

const seedQcWarehouse = async (): Promise<string> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const warehouse = await prisma.warehouse.create({
        data: { slug: `${QC_WAREHOUSE_PREFIX}${tag}`, name: `QC Arrival ${tag}`, type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", updated_by: "arrival-fixture@test.local" },
        select: { slug: true },
    });
    return warehouse.slug;
};

// The destination of an arrival (BR12): an active STANDARD RM warehouse. The arrival also needs one active QC_INCOMING warehouse (A6).
const seedDestination = async (): Promise<string> => {
    await seedQcWarehouse();
    const tag = crypto.randomUUID().slice(0, 8);
    const warehouse = await prisma.warehouse.create({
        data: { slug: `${QC_WAREHOUSE_PREFIX}dst-${tag}`, name: `Arrival destination ${tag}`, type: ["RAW_MATERIAL"], stock_role: "STANDARD", updated_by: "arrival-fixture@test.local" },
        select: { slug: true },
    });
    return warehouse.slug;
};

const arrive = (po: TrackingPoFixture, shipmentSlug: string, warehouse: string, expectedRevision = 1) =>
    trackingService.arriveShipment(po.po_slug, shipmentSlug, {
        idempotency_key: crypto.randomUUID(),
        expected_revision: expectedRevision,
        arrived_on: jakartaDate(),
        destination_warehouse_slug: warehouse,
        sj_number: "SJ-QC-001",
        sj_date: jakartaDate(),
    }, ARRIVER, arrivalFiles());

const cancelArrival = (slug: string, version = 1) =>
    incomingService.cancel(slug, { expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Barang belum datang" }, SYSTEM_ACTOR);

describe("AB5: the old create path is refused", () => {
    test("POST /qc/incoming answers 409 ARRIVAL_VIA_TRACKING and creates no incoming", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const warehouse = await seedQcWarehouse();

        const response = await app.request(BASE, {
            method: "POST",
            headers: { Authorization: `Bearer ${creatorToken}`, "content-type": "application/json" },
            body: JSON.stringify({
                po_slug: po.po_slug,
                expected_po_version: po.version,
                idempotency_key: crypto.randomUUID(),
                sj_number: "SJ-OLD-001",
                sj_date: jakartaDate(),
                qc_warehouse_slug: warehouse,
                items: [{ po_item_slug: po.po_item_slugs[0], sj_qty: 10 }],
            }),
        });

        expect(response.status).toBe(409);
        expect(((await response.json()) as { code?: string }).code).toBe("ARRIVAL_VIA_TRACKING");
        expect(await prisma.qCIncoming.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("401 without a token and 403 without qc:incoming:create stay before the refusal", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const noCreate = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [PERMISSIONS.qc.incomingRead], is_system: false, email: "staff@test.local" });

        expect((await app.request(BASE, { method: "POST", body: "{}" })).status).toBe(401);
        const forbidden = await app.request(BASE, {
            method: "POST", headers: { Authorization: `Bearer ${noCreate}`, "content-type": "application/json" }, body: JSON.stringify({ po_slug: po.po_slug }),
        });
        expect(forbidden.status).toBe(403);
    });
});

describe("a QC cancel of an arrival incoming reopens the shipment", () => {
    test("clears arrived_on and the ship date the arrival set, unlinks the incoming, and keeps the shipment reference in the audit event", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { reference: "SJ-SUP-09", items: [{ index: 0, qty: 40 }] });
        const warehouse = await seedDestination();
        const { arrival } = await arrive(po, shipment.slug, warehouse);

        const { incoming } = await cancelArrival(arrival.qc_incoming.slug);

        expect(incoming.status).toBe("CANCELLED");
        const stored = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } });
        expect(stored.arrived_on).toBeNull();
        expect(stored.shipped_on).toBeNull();
        expect(stored.revision).toBe(3);
        const cancelled = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: arrival.qc_incoming.slug }, include: { items: true } });
        expect(cancelled.tracking_shipment_id).toBeNull();
        expect(Number(cancelled.items[0]!.allocated_qty)).toBe(0);
        const event = await prisma.qCAuditEvent.findFirstOrThrow({ where: { incoming_id: cancelled.id, event_type: "INCOMING_CANCELLED" } });
        expect(event.payload).toMatchObject({ shipment_slug: shipment.slug });
    });

    test("keeps a ship date that the arrival did not set", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 40 }] });
        const warehouse = await seedDestination();
        const { arrival } = await arrive(po, shipment.slug, warehouse);

        await cancelArrival(arrival.qc_incoming.slug);

        const stored = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } });
        expect(stored.arrived_on).toBeNull();
        expect(stored.shipped_on?.toISOString().slice(0, 10)).toBe("2026-11-10");
    });

    test("the shipment can arrive again after the cancel, with a second incoming", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 40 }] });
        const warehouse = await seedDestination();
        const first = await arrive(po, shipment.slug, warehouse);
        await cancelArrival(first.arrival.qc_incoming.slug);

        const second = await arrive(po, shipment.slug, warehouse, 3);

        expect(second.arrival.qc_incoming.slug).not.toBe(first.arrival.qc_incoming.slug);
        expect(await prisma.qCIncoming.count({ where: { po_id: po.po_id, status: "AWAITING_RECEIPT" } })).toBe(1);
        expect(await prisma.qCIncoming.count({ where: { po_id: po.po_id } })).toBe(2);
    });
});

async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
}

async function waitUntil(done: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

async function holdPurchaseOrderLock(poId: string): Promise<{ release: () => Promise<void> }> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${poId} FOR UPDATE`;
        taken();
        await released;
    }, { timeout: 30_000 });
    await lockTaken;
    return { release: async () => { release(); await holder; } };
}

describe("T07: a QC cancel racing a second arrival (held PO lock)", () => {
    const seedRace = async () => {
        // Room 400: the first arrival takes all of it, so a second arrival fits only after the cancel.
        const po = await seedTrackingPo({ quantities: [400] });
        const first = await seedShipment(po, { shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 400 }] });
        const second = await seedShipment(po, { shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 400 }] });
        const warehouse = await seedDestination();
        const { arrival } = await arrive(po, first.slug, warehouse);
        return { po, first, second, warehouse, incomingSlug: arrival.qc_incoming.slug };
    };
    const activeAllocation = async (poId: string) => {
        const rows = await prisma.qCIncomingItem.findMany({ where: { po_id: poId, incoming: { status: { not: "CANCELLED" } } }, select: { allocated_qty: true } });
        return rows.reduce((sum, row) => sum + Number(row.allocated_qty), 0);
    };

    test("the cancel first frees the room: the second arrival is accepted, one active incoming, cap kept", async () => {
        const { po, second, warehouse, incomingSlug } = await seedRace();
        const hold = await holdPurchaseOrderLock(po.po_id);

        const cancel = cancelArrival(incomingSlug).then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
        await waitUntil(async () => (await lockWaiters()) >= 1);
        const arrival = arrive(po, second.slug, warehouse).then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
        await waitUntil(async () => (await lockWaiters()) >= 2);
        await hold.release();
        const [cancelled, arrived] = await Promise.all([cancel, arrival]);

        expect(cancelled.ok).toBe(true);
        expect(arrived.ok).toBe(true);
        expect(await activeAllocation(po.po_id)).toBe(400);
        expect(await prisma.qCIncoming.count({ where: { po_id: po.po_id, status: "AWAITING_RECEIPT" } })).toBe(1);
    });

    test("the arrival first takes the room: it is refused with 422, the cancel then reopens the first shipment", async () => {
        const { po, first, second, warehouse, incomingSlug } = await seedRace();
        const hold = await holdPurchaseOrderLock(po.po_id);

        const arrival = arrive(po, second.slug, warehouse).then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
        await waitUntil(async () => (await lockWaiters()) >= 1);
        const cancel = cancelArrival(incomingSlug).then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
        await waitUntil(async () => (await lockWaiters()) >= 2);
        await hold.release();
        const [arrived, cancelled] = await Promise.all([arrival, cancel]);

        expect(arrived.ok).toBe(false);
        if (!arrived.ok) expect(arrived.error).toMatchObject({ statusCode: 422 });
        expect(cancelled.ok).toBe(true);
        expect(await activeAllocation(po.po_id)).toBe(0);
        const reopened = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: first.id } });
        expect(reopened.arrived_on).toBeNull();
        const untouched = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: second.id } });
        expect(untouched.arrived_on).toBeNull();
    });

    test("a cancel racing an arrival of the same shipment ends with at most one active incoming and a consistent shipment", async () => {
        const { po, first, warehouse, incomingSlug } = await seedRace();
        const hold = await holdPurchaseOrderLock(po.po_id);

        const cancel = cancelArrival(incomingSlug).then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
        await waitUntil(async () => (await lockWaiters()) >= 1);
        // The cancel waits for the PO lock, so the shipment still shows as arrived. The unlocked read of the arrival command
        // (plan N9) refuses it before any object is stored or lock is asked for; the checks under the locks stay the authority.
        const arrived = await arrive(po, first.slug, warehouse, 2).then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
        expect(arrived.ok).toBe(false);
        if (!arrived.ok) expect(arrived.error).toMatchObject({ statusCode: 409, code: "SHIPMENT_ALREADY_ARRIVED" });
        await hold.release();
        await cancel;

        const active = await prisma.qCIncoming.count({ where: { tracking_shipment_id: first.id, status: { not: "CANCELLED" } } });
        expect(active).toBeLessThanOrEqual(1);
        const stored = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: first.id } });
        expect(stored.arrived_on !== null).toBe(active === 1);
    });
});
