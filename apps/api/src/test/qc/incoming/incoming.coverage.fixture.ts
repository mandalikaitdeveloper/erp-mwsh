import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { arrivalRoomQty, loadSupplierCoverage } from "../../../lib/purchase-coverage/coverage.js";
import { ConflictError, ValidationError } from "../../../lib/errors.js";
import { cleanupTracking, day, seedItemTrackingPo, seedShipment, trackingActor, type ItemTrackingPoFixture } from "../../purchase/tracking/tracking.fixture.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { setMainWarehouse } from "../../fixtures/main-warehouse.js";
import { cleanupQcRows } from "../qc.fixture.js";
import { seedItemReceipt, type ItemQcPo } from "../../purchase/po/po-item-qc.fixture.js";
import { countBody, countItem, type CountRow } from "./incoming.count-body.fixture.js";
import { jakartaDate, saveShipmentDocuments, SYSTEM_ACTOR } from "./incoming.fixture.js";

// The helpers read only the common PO fields, so an item PO (`seedCountPo`) and an old-row PO (the BR3 cases) both fit.
type TrackingPoFixture = Pick<ItemTrackingPoFixture, "po_id" | "po_slug" | "po_item_ids" | "po_item_slugs">;

// Receipt flow T5 support, on ITEM rows (S4-2b T11), with main's HOLD at the physical receipt (back-merge BR5, AC6): COUNT incomings
// are created through the item shipment save (the only create path after the release, BR28), then received and counted through
// the QC service. One PO item per PO keeps the quantities readable. The shipment destination is the main RM Warehouse (BR13):
// `seedCoverageWarehouse` makes it the holder.
export const COVERAGE_WAREHOUSE_PREFIX = "qc-cov5-wh-";

export const ARRIVER = trackingActor(
    [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.trackingWrite, PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReceive, PERMISSIONS.qc.incomingCreate],
    "cov5-arriver",
);

/** An item PO with one line per ordered quantity (`cleanupTracking` removes it and its item ledger rows). */
export const seedCountPo = async (...ordered: number[]): Promise<ItemTrackingPoFixture> => seedItemTrackingPo({ quantities: ordered });

/**
 * The destination of a coverage arrival: a new RM Warehouse that becomes the main RM Warehouse (BR13, BR34). The arrival also
 * needs the one QC Warehouse Q (BR35), created when the database has none. A second call moves the mark to the new Warehouse.
 */
export const seedCoverageWarehouse = async (): Promise<string> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const destination = await prisma.warehouse.create({
        data: { slug: `${COVERAGE_WAREHOUSE_PREFIX}${tag}`, name: `Coverage destination ${tag}`, type: ["RAW_MATERIAL"], stock_role: "STANDARD", updated_by: "cov5-fixture@test.local" },
        select: { id: true, slug: true },
    });
    await ensureQcWarehouse();
    await setMainWarehouse("RAW_MATERIAL", destination.id);
    return destination.slug;
};

/** Removes the QC rows, the receipt and item ledger rows of the seeded POs, the tracking rows, and the coverage warehouses. */
export const cleanupCoverage = async (): Promise<void> => {
    await cleanupQcRows();
    await cleanupTracking();
    await prisma.warehouse.updateMany({ where: { slug: { startsWith: COVERAGE_WAREHOUSE_PREFIX }, main_kind: { not: null } }, data: { main_kind: null } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: COVERAGE_WAREHOUSE_PREFIX } } });
    await ensureQcWarehouse();
};

/** One shipment of `qty` for the single PO item, saved with a document: a COUNT incoming in AWAITING_RECEIPT (BR2). */
export const arriveShipmentOf = async (po: TrackingPoFixture, qty: number, warehouse: string, reference = `SJ-${crypto.randomUUID().slice(0, 6)}`) => {
    const shipment = await seedShipment(po, { reference, shipped_on: day("2026-11-10"), items: [{ index: 0, qty }] });
    const { arrival } = await arriveRaw(po, shipment.slug, warehouse, reference);
    return { shipment, incomingSlug: arrival.qc_incoming.slug };
};

/** The shipment save that adds the Surat Jalan file to an existing shipment (the name stays for the callers of the old arrival). */
export const arriveRaw = async (po: TrackingPoFixture, shipmentSlug: string, warehouse: string, reference = "SJ-COV5") => {
    const result = await saveShipmentDocuments(po.po_slug, shipmentSlug, { destination_warehouse_slug: warehouse, delivery_note_number: reference, delivery_note_date: jakartaDate(), actor: ARRIVER });
    // Old flow on purpose (BR20): these fixtures keep the COUNT rule that a part A arrival had. A DIRECT arrival is part B.
    await prisma.qCIncoming.update({ where: { slug: result.arrival.qc_incoming.slug }, data: { coverage_rule: "COUNT" } });
    return result;
};

export type IncomingView = Awaited<ReturnType<typeof incomingService.detail>>;

export const incomingOf = (slug: string): Promise<IncomingView> => incomingService.detail(slug, SYSTEM_ACTOR);

/** Receives `qty` of the first PO item. The new lot gets the batch `B-<position>` of its place in the Incoming (final-decision BR43). */
export const receivePhysical = async (
    po: TrackingPoFixture, incomingSlug: string, qty: number,
    extra: { over_receipt_reason?: string; confirm_over_tolerance?: boolean } = {},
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
            ...extra,
        }],
    }, SYSTEM_ACTOR)).incoming;
};

/** The count body of the first lot. The row takes the unit of the item line, so a KG lot gets its weight (BR16). */
export const countInputOf = (current: IncomingView, row: CountRow) => {
    const item = current.items![0]!;
    return countBody(current, [countItem(item.lots[0]!, { unit: item.unit.name, ...row })]);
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

// ─── Remainder cancel and amend floor of an old-row PO ───────────────────────
// BR3 (N14) hides an old-row PO from the PO service, so the cancel and the amend of the PO suites answer 404 for the PO of
// `seedCountPo`. These two helpers write the same rows directly and apply the same coverage rule (`arrivalRoomQty`, the amend
// floor of `amend.service.ts`), under the same PO row lock, so the QC assertions of the coverage suite stay.
export const cancelRemainderDirect = (po: TrackingPoFixture, cancelQty: number, expectedVersion?: number) =>
    prisma.$transaction(async (tx) => {
        const [lock] = await tx.$queryRaw<Array<{ version: number }>>`SELECT version FROM purchase_orders WHERE id = ${po.po_id} FOR UPDATE`;
        if (expectedVersion !== undefined && lock!.version !== expectedVersion) throw new ConflictError("Versi Purchase Order sudah berubah");
        const [coverage] = await loadSupplierCoverage(tx, [po.po_id]);
        if (cancelQty > arrivalRoomQty(coverage).toNumber()) throw new ValidationError("Qty pembatalan melebihi sisa outstanding");
        await tx.purchaseOrderItem.update({ where: { id: coverage!.po_item_id }, data: { cancelled_qty: { increment: cancelQty } } });
        return tx.purchaseOrder.update({ where: { id: po.po_id }, data: { version: { increment: 1 } }, select: { version: true } });
    });

/** The lowest ordered quantity of the line: cancelled, received, missing, reserved by Incoming, and received but uncounted. */
export const amendFloorOf = async (po: TrackingPoFixture): Promise<number> => {
    const [line] = await prisma.purchaseOrderItem.findMany({ where: { po_id: po.po_id }, select: { cancelled_qty: true } });
    const row = await coverageOf(po);
    return line!.cancelled_qty.plus(row.supplier_received_qty).plus(row.legacy_missing_qty).plus(row.active_incoming_qty).plus(row.uncounted_received_qty).toNumber();
};

/**
 * Item twin of a physical receipt of a COUNT incoming that nobody counted yet: the receipt row, the COUNT incoming, its item,
 * and one lot with `counted_at` null (direct rows: the QC receive service of an item line is S4-2). The coverage shows
 * `qty` as received but uncounted.
 */
export const seedItemUncountedLot = async (po: ItemQcPo, qty: number) => {
    const receipt = await seedItemReceipt(po, { qty });
    const tag = crypto.randomUUID().slice(0, 8);
    const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: receipt.po_item_id }, select: { item_id: true, item_type: true } });
    const incoming = await prisma.qCIncoming.create({ data: {
        slug: `piqc-in-${tag}`, incoming_number: `QCI-PIQC-${tag}`.slice(0, 30), po_id: po.po_id, qc_warehouse_id: po.qc_warehouse_id, destination_warehouse_id: po.warehouse_id,
        coverage_rule: "COUNT", delivery_note_number: `SJ-${tag}`, delivery_note_date: new Date(), status: "QUALITY_CHECK", received_on: new Date(), receipt_id: receipt.receipt_id,
        created_by: "cov-item@test.local", created_by_id: "cov-item-fixture",
    } });
    const incomingItem = await prisma.qCIncomingItem.create({ data: {
        slug: `piqc-in-item-${tag}`, incoming_id: incoming.id, po_id: po.po_id, po_item_id: receipt.po_item_id, item_id: line.item_id, item_type: line.item_type,
        delivery_note_qty: qty, received_qty: qty,
    } });
    await prisma.qCLot.create({ data: {
        slug: `piqc-lot-${tag}`, lot_code: `LOT-PIQC-${tag}`, incoming_id: incoming.id, incoming_item_id: incomingItem.id, po_item_id: receipt.po_item_id,
        item_id: line.item_id, item_type: line.item_type, qc_warehouse_id: po.qc_warehouse_id, destination_warehouse_id: po.warehouse_id,
        receipt_item_id: receipt.receipt_item_id, received_qty: qty, accepted_qty: qty, hold_qty: qty, stock_place: "QC_WAREHOUSE",
    } });
    return incoming;
};
