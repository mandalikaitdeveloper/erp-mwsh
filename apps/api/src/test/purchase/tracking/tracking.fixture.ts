import { Prisma } from "@prisma/client";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import type { RequestUser } from "../../../types/index.js";
import { seedOrderedPo, type OrderedPoFixture } from "../receipt/receipt.fixtures.js";

// Shared support of the Purchase Order Tracking suites. The fixture reuses the Purchase receipt PO seed, whose slug
// prefix ("prcv-tst-") is shared with the receipt suites, so the cleanup never goes by prefix: it removes only the
// rows of the POs that `seedTrackingPo` created (a registry of their ids), child rows first (L144), and leaves the
// guarded global reset (`resetDatabase`) to the test preload.
type Owned = { po_id: string; po_slug: string; supplier_id: number; warehouse_id: string; rm_ids: string[] };
const owned: Owned[] = [];

export type TrackingCategory = "IMPORT" | "LOCAL" | "FRAGRANCE";
export type TrackingPoStatus = "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED" | "DRAFT" | "PENDING_APPROVAL";

export const TRACKING_PERMS = {
    read: PERMISSIONS.purchase.trackingRead,
    write: PERMISSIONS.purchase.trackingWrite,
    importRead: PERMISSIONS.purchase.importRead,
    localRead: PERMISSIONS.purchase.localRead,
    fragranceRead: PERMISSIONS.purchase.fragranceRead,
} as const;

export const ALL_CATEGORY_READ: PermissionKey[] = [TRACKING_PERMS.importRead, TRACKING_PERMS.localRead, TRACKING_PERMS.fragranceRead];

/** A non-system actor with exactly the given permission keys. */
export const trackingActor = (perms: string[], label = "reader"): RequestUser => ({
    id: `trk-${label}`,
    role: "purchasing",
    perms,
    email: `trk-${label}@test.local`,
    is_system: false,
});

export const TRACKING_READER = trackingActor([TRACKING_PERMS.read, ...ALL_CATEGORY_READ], "reader");
export const TRACKING_WRITER = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.write, ...ALL_CATEGORY_READ], "writer");
export const TRACKING_SYSTEM: RequestUser = { id: "trk-system", role: "system", perms: [], email: "trk-system@test.local", is_system: true };

export const day = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

/**
 * Removes only the rows of the POs seeded by `seedTrackingPo` since the last successful cleanup, children before
 * parents. The cleanup is ONE transaction: it either removes everything or nothing, so the ids it derives from the
 * database (incomings, QC warehouses, receipts, stock movements) are never lost by a half-finished attempt. The
 * registry keeps its ids until the transaction committed, so a failed cleanup is retried from the same state.
 * Shared rows such as the monthly receipt sequence are not touched: the global reset owns them.
 */
export const cleanupTracking = async (): Promise<void> => {
    const batch = [...owned];
    if (batch.length === 0) return;
    const poIds = batch.map((row) => row.po_id);
    const inPos = { in: poIds };

    await prisma.$transaction(async (tx) => {
    // Inside the transaction every statement below runs on `tx`: the name shadows the module client on purpose.
    const prisma = tx;

    // Activity events of the tracking routes name the PO slug; they are written for the staff test account.
    await prisma.loggingActivity.deleteMany({ where: { OR: batch.map((row) => ({ description: { contains: row.po_slug } })) } });

    await prisma.purchaseTrackingChange.deleteMany({ where: { po_id: inPos } });

    // QC rows of these POs (seedCountCorrection, arrivals): audit events, corrections and counts first, QC warehouses last.
    // An arrival links its incoming to a shipment (qc_incomings.tracking_shipment_id), so the incomings go before the shipments.
    const incomings = await prisma.qCIncoming.findMany({ where: { po_id: inPos }, select: { id: true, qc_warehouse_id: true } });
    const incomingIds = incomings.map((row) => row.id);
    // An arrival holds its Surat Jalan files. The deferred trigger of the migration checks at commit, when the incomings are gone.
    await prisma.qCAttachment.deleteMany({ where: { incoming_id: { in: incomingIds } } });
    await prisma.qCAuditEvent.deleteMany({ where: { incoming_id: { in: incomingIds } } });
    await prisma.purchaseReceiptQuantityCorrection.deleteMany({ where: { po_id: inPos, reversal_of_id: { not: null } } });
    await prisma.purchaseReceiptQuantityCorrection.deleteMany({ where: { po_id: inPos } });
    await prisma.purchaseRejectFollowup.deleteMany({ where: { po_id: inPos } });
    await prisma.qCIncomingCorrection.deleteMany({ where: { incoming_id: { in: incomingIds } } });
    await prisma.qCDecision.deleteMany({ where: { incoming_id: { in: incomingIds } } });
    // A count difference restricts its count (L290). A count with baris isi needs `cleanupQcRows` first: its rows refuse a delete.
    await prisma.notification.deleteMany({ where: { count: { incoming_id: { in: incomingIds } } } });
    await prisma.qCCount.deleteMany({ where: { incoming_id: { in: incomingIds } } });
    await prisma.qCLot.deleteMany({ where: { incoming_id: { in: incomingIds } } });
    await prisma.qCIncomingItem.deleteMany({ where: { incoming_id: { in: incomingIds } } });
    await prisma.qCIncoming.deleteMany({ where: { id: { in: incomingIds } } });
    await prisma.purchaseTrackingShipmentItem.deleteMany({ where: { po_id: inPos } });
    await prisma.purchaseTrackingShipment.deleteMany({ where: { po_id: inPos } });
    await prisma.purchaseTrackingProductionBatch.deleteMany({ where: { po_id: inPos } });
    await prisma.purchaseTrackingProduction.deleteMany({ where: { po_id: inPos } });
    // The remark row restricts its PO (L290).
    await prisma.purchaseTrackingPoRemark.deleteMany({ where: { po_id: inPos } });
    const qcWarehouseIds = incomings.map((row) => row.qc_warehouse_id);
    await prisma.rMStock.deleteMany({ where: { location_id: { in: qcWarehouseIds } } });

    // Receipts, their stock movements and the PO rows (the receipt and reversal rows are the tracking POs' own).
    const receipts = await prisma.purchaseReceipt.findMany({ where: { po_id: inPos }, select: { id: true, receipt_number: true } });
    const receiptIds = receipts.map((row) => row.id);
    const receiptItems = await prisma.purchaseReceiptItem.findMany({ where: { receipt_id: { in: receiptIds } }, select: { stock_movement_id: true } });
    const movementIds = receiptItems.flatMap((row) => (row.stock_movement_id === null ? [] : [row.stock_movement_id]));
    await prisma.purchaseReceiptItem.deleteMany({ where: { receipt_id: { in: receiptIds } } });
    await prisma.purchaseReceipt.deleteMany({ where: { id: { in: receiptIds } } });
    await prisma.stockMovement.deleteMany({ where: { id: { in: movementIds } } });
    await prisma.rMStock.deleteMany({ where: { location_id: { in: batch.map((row) => row.warehouse_id) } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: inPos } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: inPos } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: inPos } });
    await prisma.purchaseOrder.deleteMany({ where: { id: inPos } });
    await prisma.supplierMaterial.deleteMany({ where: { supplier_id: { in: batch.map((row) => row.supplier_id) } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { in: batch.flatMap((row) => row.rm_ids) } } });
    await prisma.supplier.deleteMany({ where: { id: { in: batch.map((row) => row.supplier_id) } } });
    await prisma.warehouse.deleteMany({ where: { id: { in: batch.map((row) => row.warehouse_id) } } });
    // A received incoming has a receipt in its QC warehouse (RESTRICT): the QC warehouses go after the receipts.
    await prisma.warehouse.deleteMany({ where: { id: { in: qcWarehouseIds } } });
    }, { timeout: 60_000 });

    // The transaction committed: forget exactly the ids of this batch (a PO seeded meanwhile stays registered).
    const done = new Set(poIds);
    for (let index = owned.length - 1; index >= 0; index -= 1) if (done.has(owned[index]!.po_id)) owned.splice(index, 1);
};

export type TrackingPoFixture = OrderedPoFixture & { category: TrackingCategory; supplier_slug: string; supplier_name: string };

/** An issued PO of one category: the receipt seed plus category, status, date, units and cancelled quantities. */
export const seedTrackingPo = async (input: {
    quantities: number[];
    category?: TrackingCategory;
    status?: TrackingPoStatus;
    po_date?: Date;
    units?: string[];
    cancelled?: number[];
    payment_status?: "UNPAID" | "PARTIALLY_PAID" | "PAID";
}): Promise<TrackingPoFixture> => {
    const category = input.category ?? "LOCAL";
    const po = await seedOrderedPo({ version: 1, ordered_quantities: input.quantities });
    const row = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { supplier_id: true } });
    const supplier = await prisma.supplier.update({
        where: { id: row.supplier_id },
        data: { source: category === "IMPORT" ? "IMPORT" : "LOCAL", is_fragrance: category === "FRAGRANCE" },
        select: { slug: true, name: true },
    });
    await prisma.purchaseOrder.update({
        where: { id: po.po_id },
        data: {
            status: input.status ?? "ORDERED",
            ...(input.po_date && { po_date: input.po_date }),
            ...(input.payment_status && { payment_status: input.payment_status }),
        },
    });
    for (const [index, itemId] of po.po_item_ids.entries()) {
        await prisma.purchaseOrderItem.update({
            where: { id: itemId },
            data: {
                ...(input.units?.[index] && { rm_uom_snapshot: input.units[index] }),
                ...(input.cancelled?.[index] !== undefined && { cancelled_qty: new Prisma.Decimal(input.cancelled[index]!) }),
            },
        });
    }
    owned.push({ po_id: po.po_id, po_slug: po.po_slug, supplier_id: row.supplier_id, warehouse_id: po.warehouse_id, rm_ids: po.rm_ids });
    return { ...po, category, supplier_slug: supplier.slug, supplier_name: supplier.name };
};

export type ShipmentSeed = {
    transport_method?: string;
    reference?: string | null;
    shipped_on?: Date | null;
    eta_date?: Date | null;
    /** Keep it null unless `eta_date` = `shipped_on` + days: the coherence CHECK refuses any other row (BR26). */
    transit_days?: number | null;
    arrived_on?: Date | null;
    created_at?: Date;
    items: Array<{ index: number; qty: number }>;
};

export const seedShipment = async (po: TrackingPoFixture, input: ShipmentSeed) => {
    const shipment = await prisma.purchaseTrackingShipment.create({
        data: {
            slug: `trk-shipment-${crypto.randomUUID()}`,
            po_id: po.po_id,
            transport_method: input.transport_method ?? "SEA",
            reference: input.reference ?? null,
            shipped_on: input.shipped_on ?? null,
            eta_date: input.eta_date ?? null,
            transit_days: input.transit_days ?? null,
            arrived_on: input.arrived_on ?? null,
            ...(input.created_at && { created_at: input.created_at }),
            created_by: "seed@test.local",
            updated_by: "seed@test.local",
        },
    });
    await prisma.purchaseTrackingShipmentItem.createMany({
        data: input.items.map((item) => ({
            shipment_id: shipment.id,
            po_id: po.po_id,
            po_item_id: po.po_item_ids[item.index]!,
            quantity: new Prisma.Decimal(item.qty),
        })),
    });
    return shipment;
};

export const seedProduction = async (
    po: TrackingPoFixture,
    index: number,
    input: {
        stage?: "WAITING" | "IN_PRODUCTION" | "READY_TO_SHIP";
        blocker_note?: string | null;
        planned_start_date?: Date | null;
        planned_finish_date?: Date | null;
        actual_start_date?: Date | null;
        actual_finish_date?: Date | null;
        /** Set only with a start date and finish = start + days: the coherence CHECK refuses any other row (BR17). */
        production_days?: number | null;
        check_required?: boolean;
    } = {},
) => {
    const row = await prisma.purchaseTrackingProduction.create({
        data: {
            po_id: po.po_id,
            po_item_id: po.po_item_ids[index]!,
            stage: input.stage ?? "IN_PRODUCTION",
            blocker_note: input.blocker_note ?? null,
            planned_start_date: input.planned_start_date ?? null,
            planned_finish_date: input.planned_finish_date ?? null,
            actual_start_date: input.actual_start_date ?? null,
            actual_finish_date: input.actual_finish_date ?? null,
            production_days: input.production_days ?? null,
            check_required: input.check_required ?? false,
            created_by: "seed@test.local",
            updated_by: "seed@test.local",
        },
    });
    // Production batches (PB-BR3, PB-BR6): the summary row has one batch 1 of the whole net quantity, as the migration gives
    // every legacy row. A fully cancelled item has none.
    const item = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.po_item_ids[index]! }, select: { ordered_qty: true, cancelled_qty: true } });
    const net = item.ordered_qty.minus(item.cancelled_qty);
    if (net.greaterThan(0)) {
        await prisma.purchaseTrackingProductionBatch.create({
            data: {
                slug: `pbt-${crypto.randomUUID()}`, po_id: po.po_id, po_item_id: po.po_item_ids[index]!, batch_no: 1, quantity: net,
                stage: row.stage, planned_start_date: row.planned_start_date, planned_finish_date: row.planned_finish_date,
                actual_start_date: row.actual_start_date, actual_finish_date: row.actual_finish_date, production_days: row.production_days,
                check_required: row.check_required, blocker_note: row.blocker_note, revision: row.revision,
                created_by: "seed@test.local", updated_by: "seed@test.local",
            },
        });
    }
    return row;
};
