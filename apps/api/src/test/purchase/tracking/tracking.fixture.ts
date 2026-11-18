import { Prisma } from "@prisma/client";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupQcCoverageWarehouses, cleanupQcRows } from "../../qc/qc.fixture.js";
import { cleanupReceiptFixtures, seedOrderedPo, type OrderedPoFixture } from "../receipt/receipt.fixtures.js";

// Shared support of the Purchase Order Tracking suites. The fixture reuses the Purchase receipt PO seed
// (prefix "prcv-tst-"), so the receipt cleanup removes the POs. Tracking rows restrict their PO and
// PO Items (L144): this cleanup deletes them first.
const PO_PREFIX = "prcv-tst-";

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
export const trackingActor = (perms: PermissionKey[], label = "reader"): RequestUser => ({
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

export const cleanupTracking = async (): Promise<void> => {
    const where = { po: { slug: { startsWith: PO_PREFIX } } };
    await prisma.purchaseTrackingChange.deleteMany({ where });
    await prisma.purchaseTrackingShipmentItem.deleteMany({ where });
    await prisma.purchaseTrackingShipment.deleteMany({ where });
    await prisma.purchaseTrackingProduction.deleteMany({ where });
    await cleanupQcRows();
    await cleanupQcCoverageWarehouses();
    await cleanupReceiptFixtures();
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
    return { ...po, category, supplier_slug: supplier.slug, supplier_name: supplier.name };
};

export type ShipmentSeed = {
    transport_method?: string;
    reference?: string | null;
    shipped_on?: Date | null;
    eta_date?: Date | null;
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
    input: { stage?: "WAITING" | "IN_PRODUCTION" | "READY_TO_SHIP"; blocker_note?: string | null; planned_finish_date?: Date | null } = {},
) =>
    prisma.purchaseTrackingProduction.create({
        data: {
            po_id: po.po_id,
            po_item_id: po.po_item_ids[index]!,
            stage: input.stage ?? "IN_PRODUCTION",
            blocker_note: input.blocker_note ?? null,
            planned_finish_date: input.planned_finish_date ?? null,
            created_by: "seed@test.local",
            updated_by: "seed@test.local",
        },
    });
