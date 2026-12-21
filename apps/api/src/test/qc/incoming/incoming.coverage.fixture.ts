import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { loadSupplierCoverage } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import { cleanupTracking, day, seedShipment, seedTrackingPo, trackingActor, type TrackingPoFixture } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupQcRows } from "../qc.fixture.js";
import { jakartaDate, saveShipmentDocuments, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { countBody, countItem, type CountRow } from "./incoming.count-body.fixture.js";

// Receipt flow T5 support: COUNT incomings are created through the Tracking arrival (the only create path after the
// release), then received and counted through the QC service. One PO item per PO keeps the quantities readable.
export const COVERAGE_WAREHOUSE_PREFIX = "qc-cov5-wh-";

export const ARRIVER = trackingActor(
    [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.trackingWrite, PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReceive, PERMISSIONS.qc.incomingCreate],
    "cov5-arriver",
);

const seededPos: TrackingPoFixture[] = [];

/** One PO item per quantity. The arrive, receive, and count helpers below act on the first item. */
export const seedCountPo = async (...ordered: number[]): Promise<TrackingPoFixture> => {
    const po = await seedTrackingPo({ quantities: ordered });
    seededPos.push(po);
    return po;
};

/**
 * The destination of a coverage arrival: an active STANDARD RM warehouse (BR12). The arrival also needs one active
 * QC_INCOMING warehouse for its QC documents (A6); one is created here when the fixture has none.
 */
export const seedCoverageWarehouse = async (): Promise<string> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const destination = await prisma.warehouse.create({
        data: { slug: `${COVERAGE_WAREHOUSE_PREFIX}${tag}`, name: `Coverage destination ${tag}`, type: ["RAW_MATERIAL"], stock_role: "STANDARD", updated_by: "cov5-fixture@test.local" },
        select: { slug: true },
    });
    const qc = await prisma.warehouse.findFirst({ where: { stock_role: "QC_INCOMING", deleted_at: null, slug: { startsWith: COVERAGE_WAREHOUSE_PREFIX } }, select: { id: true } });
    if (!qc) {
        await prisma.warehouse.create({
            data: { slug: `${COVERAGE_WAREHOUSE_PREFIX}qc-${tag}`, name: `QC Coverage ${tag}`, type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", updated_by: "cov5-fixture@test.local" },
        });
    }
    return destination.slug;
};

/** Removes the QC rows, the receipt and stock rows of the seeded POs, the tracking rows, and the QC warehouses. */
export const cleanupCoverage = async (): Promise<void> => {
    await cleanupQcRows();
    const poIds = seededPos.map((po) => po.po_id);
    const rmIds = seededPos.flatMap((po) => po.rm_ids);
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.stockMovement.deleteMany({ where: { entity_type: "RM", entity_id: { in: rmIds }, correction_of_id: { not: null } } });
    await prisma.stockMovement.deleteMany({ where: { entity_type: "RM", entity_id: { in: rmIds } } });
    await prisma.rMStock.deleteMany({ where: { rm_id: { in: rmIds } } });
    await cleanupTracking();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: COVERAGE_WAREHOUSE_PREFIX } } });
    seededPos.length = 0;
};

/** One shipment of `qty` for the single PO item, saved with a document: a COUNT incoming in AWAITING_RECEIPT (BR2). */
export const arriveShipmentOf = async (po: TrackingPoFixture, qty: number, warehouse: string, reference = `SJ-${crypto.randomUUID().slice(0, 6)}`) => {
    const shipment = await seedShipment(po, { reference, shipped_on: day("2026-11-10"), items: [{ index: 0, qty }] });
    const { arrival } = await arriveRaw(po, shipment.slug, warehouse, reference);
    return { shipment, incomingSlug: arrival.qc_incoming.slug };
};

/** The shipment save that adds the Surat Jalan file to an existing shipment (the name stays for the callers of the old arrival). */
export const arriveRaw = async (po: TrackingPoFixture, shipmentSlug: string, warehouse: string, reference = "SJ-COV5") => {
    const result = await saveShipmentDocuments(po.po_slug, shipmentSlug, { destination_warehouse_slug: warehouse, sj_number: reference, sj_date: jakartaDate(), actor: ARRIVER });
    // Old flow on purpose (BR20): these fixtures keep the COUNT rule that a part A arrival had. A DIRECT arrival is part B.
    await prisma.qCIncoming.update({ where: { slug: result.arrival.qc_incoming.slug }, data: { coverage_rule: "COUNT" } });
    return result;
};

/**
 * One shipment of `qty` for the first PO item with its documents, not received yet. The Incoming keeps the rule DIRECT of
 * every new shipment, and `unit` is the unit that the count uses. Returns the slug of the Incoming.
 */
export const arriveDirect = async (po: TrackingPoFixture, qty: number, warehouse: string, unit = "PCS"): Promise<string> => {
    const reference = `SJ-${crypto.randomUUID().slice(0, 6)}`;
    const shipment = await seedShipment(po, { reference, shipped_on: day("2026-11-10"), items: [{ index: 0, qty }] });
    const { arrival } = await saveShipmentDocuments(po.po_slug, shipment.slug, { destination_warehouse_slug: warehouse, sj_number: reference, sj_date: jakartaDate() });
    await prisma.qCIncomingItem.updateMany({ where: { incoming: { slug: arrival.qc_incoming.slug } }, data: { uom_snapshot: unit } });
    return arrival.qc_incoming.slug;
};

export type IncomingView = Awaited<ReturnType<typeof incomingService.detail>>;

export const incomingOf = (slug: string): Promise<IncomingView> => incomingService.detail(slug, SYSTEM_ACTOR);

/** Receives `qty` of the first PO item. The new lot gets the batch `B-<position>` of its place in the Incoming (final-decision BR43). */
export const receivePhysical = async (
    po: TrackingPoFixture, incomingSlug: string, qty: number, over_receipt_reason?: string, confirm_over_tolerance?: boolean,
): Promise<IncomingView> => {
    const current = await incomingOf(incomingSlug);
    const position = (current.items ?? []).flatMap((item) => item.lots).length + 1;
    return (await incomingService.receive(incomingSlug, {
        expected_version: current.version,
        expected_po_version: current.po.version,
        idempotency_key: crypto.randomUUID(),
        received_on: jakartaDate(),
        items: [{
            po_item_slug: po.po_item_slugs[0]!, received_qty: qty, supplier_batch: `B-${position}`,
            ...(over_receipt_reason !== undefined && { over_receipt_reason }), ...(confirm_over_tolerance !== undefined && { confirm_over_tolerance }),
        }],
    }, SYSTEM_ACTOR)).incoming;
};

/** The row takes the unit of the item, so a KG lot gets its weight. */
export const countInputOf = (current: IncomingView, row: CountRow) => {
    const item = current.items![0]!;
    return countBody(current, [countItem(item.lots[0]!, { unit: item.rm.uom ?? "", ...row })]);
};

export const countLot = async (incomingSlug: string, row: CountRow): Promise<IncomingView> => {
    const current = await incomingOf(incomingSlug);
    return (await incomingService.recordCounts(incomingSlug, countInputOf(current, row), SYSTEM_ACTOR)).incoming;
};

/** Supplier coverage of the PO item, read through the one coverage source. */
export const coverageOf = async (po: TrackingPoFixture) => {
    const [row] = await loadSupplierCoverage(prisma, [po.po_id]);
    return row!;
};

// ─── Held-lock race support (T07) ────────────────────────────────────────────
export async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
}

export async function waitUntil(done: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

export async function holdPurchaseOrderLock(poId: string): Promise<{ release: () => Promise<void> }> {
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

export type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
export const settle = <T>(run: Promise<T>): Promise<Settled<T>> =>
    run.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));

/**
 * Starts the two operations in order behind a held PO lock: the first queues, then the second queues, then the lock
 * is released, so the PO lock queue decides the order (the first started runs first).
 */
export async function raceBehindPoLock<A, B>(poId: string, first: () => Promise<A>, second: () => Promise<B>): Promise<[Settled<A>, Settled<B>]> {
    const hold = await holdPurchaseOrderLock(poId);
    const base = await lockWaiters();
    const a = settle(first());
    await waitUntil(async () => (await lockWaiters()) >= base + 1);
    const b = settle(second());
    await waitUntil(async () => (await lockWaiters()) >= base + 2);
    await hold.release();
    return [await a, await b];
}
