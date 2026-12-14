import { Prisma } from "@prisma/client";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import type { RequestUser } from "../../../types/index.js";
import { nextPurchaseReceiptNumber } from "../../../lib/purchase-coverage/coverage.js";
import { derivePurchaseOrderStatusFromDb } from "../../../modules/application/purchase/internal/purchase-order.shared.js";
import { cleanupItemQcPos, seedItemOrderedPo, type ItemQcPo } from "../po/po-item-qc.fixture.js";
import { seedOrderedPo, type OrderedPoFixture } from "../receipt/receipt.fixtures.js";

// Shared support of the Purchase Order Tracking suites. Two flavors of PO exist since S4-1 (T13):
//   - `seedItemTrackingPo`: an ITEM PO (`seedItemOrderedPo`, prefix "PIQC-"). Every tracking reader and the production and
//     remark writes use item lines only (BR3), so the tracking suites seed this PO.
//   - `seedTrackingPo`: an OLD-row PO (`rm_id` lines) of the Purchase receipt seed, whose slug prefix ("prcv-tst-") is shared with
//     the receipt suites. The old QC flow (suites of `src/test/qc`) enters through the shipment save of such a PO until S12.
// The cleanup never goes by prefix for old rows: it removes only the rows of the POs that a seed function created (a registry of
// their ids), child rows first (L144). The item PO fixture removes its PO rows, items, and suppliers by its own prefix. The
// guarded global reset (`resetDatabase`) stays with the test preload.
type Owned = { po_id: string; po_slug: string; supplier_id: number; warehouse_id: string; rm_ids: string[] | null };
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
    // The suppliers, RMs, and warehouses of old-row POs go by id; those of item POs follow with the item fixture below.
    const old = batch.filter((row) => row.rm_ids !== null);
    await prisma.supplierMaterial.deleteMany({ where: { supplier_id: { in: old.map((row) => row.supplier_id) } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { in: old.flatMap((row) => row.rm_ids ?? []) } } });
    await prisma.supplier.deleteMany({ where: { id: { in: old.map((row) => row.supplier_id) } } });
    await prisma.warehouse.deleteMany({ where: { id: { in: old.map((row) => row.warehouse_id) } } });
    // A received incoming has a receipt in its QC warehouse (RESTRICT): the QC warehouses go after the receipts.
    await prisma.warehouse.deleteMany({ where: { id: { in: qcWarehouseIds } } });
    }, { timeout: 60_000 });
    // The suppliers, items, and warehouses of the item POs, by the prefix of the item PO fixture.
    if (batch.some((row) => row.rm_ids === null)) await cleanupItemQcPos();

    // The transaction committed: forget exactly the ids of this batch (a PO seeded meanwhile stays registered).
    const done = new Set(poIds);
    for (let index = owned.length - 1; index >= 0; index -= 1) if (done.has(owned[index]!.po_id)) owned.splice(index, 1);
};

/** The fields every tracking test reads from a seeded PO, item PO or old-row PO. */
export type TrackingPoCommon = {
    po_id: string;
    po_slug: string;
    po_number: string;
    po_item_ids: string[];
    po_item_slugs: string[];
    warehouse_id: string;
    version: number;
    category: TrackingCategory;
    supplier_slug: string;
    supplier_name: string;
};
export type ItemTrackingPoFixture = TrackingPoCommon & ItemQcPo;
/** The old-row PO of `seedTrackingPo`: the shape that the QC suites and the receipt suites use (`rm_ids`, `rm_slugs`). */
export type LegacyTrackingPoFixture = TrackingPoCommon & OrderedPoFixture;
export type TrackingPoFixture = LegacyTrackingPoFixture;

type SeedInput = {
    quantities: number[];
    category?: TrackingCategory;
    status?: TrackingPoStatus;
    po_date?: Date;
    units?: string[];
    cancelled?: number[];
    payment_status?: "UNPAID" | "PARTIALLY_PAID" | "PAID";
};

/** The category, status, date, units and cancelled quantities of a seeded PO: the same step for item and old rows. */
const shapePo = async (
    po: { po_id: string; po_slug: string; po_item_ids: string[]; warehouse_id: string },
    rmIds: string[] | null,
    input: SeedInput,
    lineData: (index: number) => Prisma.PurchaseOrderItemUncheckedUpdateInput | Promise<Prisma.PurchaseOrderItemUncheckedUpdateInput>,
) => {
    const category = input.category ?? "LOCAL";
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
                ...(await lineData(index)),
                ...(input.units?.[index] && { rm_uom_snapshot: input.units[index] }),
                ...(input.cancelled?.[index] !== undefined && { cancelled_qty: new Prisma.Decimal(input.cancelled[index]!) }),
            },
        });
    }
    owned.push({ po_id: po.po_id, po_slug: po.po_slug, supplier_id: row.supplier_id, warehouse_id: po.warehouse_id, rm_ids: rmIds });
    return { category, supplier_slug: supplier.slug, supplier_name: supplier.name };
};

/** An issued ITEM PO of one category: the item PO seed plus category, status, date, units and cancelled quantities. */
export const seedItemTrackingPo = async (input: SeedInput & {
    /**
     * A line unit with its frozen ratio per line (BR6, BR8): `unit` is the line unit, `ratio` the item-unit quantity of 1
     * line unit, `item_unit` the unit of the item (default KG). `{ unit: "ROLL", ratio: 500, item_unit: "PCS" }` = 1 ROLL = 500 PCS.
     */
    lines?: Array<{ unit: string; ratio: number; item_unit?: string } | undefined>;
}): Promise<ItemTrackingPoFixture> => {
    const po = await seedItemOrderedPo(input.quantities);
    const unitId = async (name: string): Promise<number> =>
        (await prisma.unit.upsert({ where: { slug: name.toLowerCase() }, update: {}, create: { slug: name.toLowerCase(), name }, select: { id: true } })).id;
    const shaped = await shapePo(po, null, input, async (index) => {
        const line = input.lines?.[index];
        // The item fixture names its unit "PIQC-KG"; the line snapshot reads "KG" like the old tracking suites expect.
        if (!line) return { rm_uom_snapshot: "KG" };
        if (line.item_unit) await prisma.item.update({ where: { id: po.item_ids[index]! }, data: { unit_id: await unitId(line.item_unit) } });
        return { unit_id: await unitId(line.unit), item_unit_ratio_n: line.ratio, item_unit_ratio_d: 1, rm_uom_snapshot: line.unit };
    });
    return { ...po, ...shaped };
};

/**
 * An issued PO of OLD rows (`rm_id` lines, no `item_id`): the receipt seed plus category, status, date, units and cancelled
 * quantities. BR3 hides it from the tracking list, detail, Delivery lists, production and remark writes, auto-start,
 * payments, the shipment reads, and the change journal. The shipment save keeps working for it (N14): the old QC flow
 * (flow.md → Legacy paths kept) enters through the shipment save until S4-2. The QC suites and the suites of the shipment
 * save seed it. A test that reads the result through a reader uses `readAsItemPo`.
 */
export const seedTrackingPo = async (input: SeedInput): Promise<LegacyTrackingPoFixture> => {
    const po = await seedOrderedPo({ version: 1, ordered_quantities: input.quantities });
    const shaped = await shapePo(po, po.rm_ids, input, () => ({}));
    return { ...po, ...shaped };
};

/**
 * Runs a tracking reader on an old-row PO: BR3 answers 404 for it, so the lines carry an item for the length of `read`
 * (direct updates, no endpoint), then they return to `item_id` null. The assertions keep their DTO shape.
 */
export const readAsItemPo = async <T>(po: Pick<TrackingPoFixture, "po_item_ids">, read: () => Promise<T>): Promise<T> => {
    // An item PO already passes the BR3 scope: nothing to lend.
    if ((await prisma.purchaseOrderItem.count({ where: { id: { in: [...po.po_item_ids] }, item_id: null } })) === 0) return read();
    const donor = await seedItemTrackingPo({ quantities: po.po_item_ids.map(() => 1) });
    const lines = await prisma.purchaseOrderItem.findMany({ where: { id: { in: [...po.po_item_ids] } }, select: { id: true, rm_id: true } });
    // The CHECKs pair the owner (`rm_id` xor `item_id`) and the unit, so each swap is one statement.
    for (const [index, id] of po.po_item_ids.entries()) {
        const { item_id, item_type, unit_id, item_unit_ratio_n, item_unit_ratio_d } = await prisma.purchaseOrderItem.findUniqueOrThrow({
            where: { id: donor.po_item_ids[index]! }, select: { item_id: true, item_type: true, unit_id: true, item_unit_ratio_n: true, item_unit_ratio_d: true },
        });
        await prisma.purchaseOrderItem.update({ where: { id }, data: { rm_id: null, item_id, item_type, unit_id, item_unit_ratio_n, item_unit_ratio_d } });
    }
    try {
        return await read();
    } finally {
        for (const line of lines) {
            await prisma.purchaseOrderItem.update({
                where: { id: line.id },
                data: { rm_id: line.rm_id, item_id: null, item_type: null, unit_id: null, item_unit_ratio_n: null, item_unit_ratio_d: null },
            });
        }
    }
};

/**
 * A direct REVERSAL of one receipt of an item PO (the tracking readers consume the rows; the receipt service of item lines is
 * S4-2): the reversal receipt and its item point at the original item, and the PO status follows the coverage again. No stock
 * movement is posted.
 */
export const seedItemReceiptReversal = async (po: Pick<ItemQcPo, "po_id" | "warehouse_id">, receipt: { receipt_id: string; receipt_item_id: string; po_item_id: string; received_qty: number }) => {
    const period = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
    await prisma.$transaction(async (tx) => {
        const current = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } });
        const reversal = await tx.purchaseReceipt.create({ data: {
            slug: `receipt-${crypto.randomUUID()}`, receipt_number: await nextPurchaseReceiptNumber(tx, period), po_id: po.po_id, warehouse_id: po.warehouse_id,
            type: "REVERSAL", receipt_date: new Date(), idempotency_key: crypto.randomUUID(), request_hash: "0".repeat(64), po_version: current.version + 1,
            notes: "Koreksi penerimaan", created_by: "tracking-fixture@test.local",
        } });
        await tx.purchaseReceiptItem.create({ data: {
            slug: `receipt-item-${crypto.randomUUID()}`, receipt_id: reversal.id, po_id: po.po_id, po_item_id: receipt.po_item_id, type: "REVERSAL",
            qty: receipt.received_qty, reversal_of_item_id: receipt.receipt_item_id, reversal_reason: "Koreksi penerimaan", created_by: "tracking-fixture@test.local",
        } });
        await tx.purchaseOrder.update({ where: { id: po.po_id }, data: { status: await derivePurchaseOrderStatusFromDb(tx, po.po_id), version: current.version + 1 } });
    });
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

export const seedShipment = async (po: Pick<TrackingPoFixture, "po_id" | "po_item_ids">, input: ShipmentSeed) => {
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
    po: Pick<TrackingPoFixture, "po_id" | "po_item_ids">,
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
