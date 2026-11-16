import { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupReceiptFixtures, RECEIPT_PREFIX, seedOrderedPo, type OrderedPoFixture } from "../../purchase/receipt/receipt.fixtures.js";
import { cleanupQcRows } from "../qc.fixture.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";

// QC Incoming test support: a receivable PO (receipt fixtures) plus QC_INCOMING warehouses.
export const QC_WAREHOUSE_PREFIX = "qcin-tst-wh-";

export const SYSTEM_ACTOR: RequestUser = {
    id: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], email: "qc-system@test.local", is_system: true,
};

/** Non-system staff with the given permission keys (403 fixtures must never be is_system). */
export const staffActor = (perms: string[], id = TEST_STAFF_ID, email = "qc-staff@test.local"): RequestUser => ({
    id, role: "staff", perms, email, is_system: false,
});

export const QC_INCOMING_KEYS = [
    PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCreate, PERMISSIONS.qc.incomingReceive,
    PERMISSIONS.qc.incomingCount, PERMISSIONS.qc.incomingDecide, PERMISSIONS.qc.incomingCorrect,
    PERMISSIONS.qc.incomingCancel,
];
export const LOCAL_PURCHASE_KEYS = [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReceive, PERMISSIONS.purchase.localReverse];

export type QcContext = {
    po: OrderedPoFixture;
    qcWarehouse: { id: string; slug: string };
    destination: { id: string; slug: string };
};

export const seedQcWarehouse = async (tag = crypto.randomUUID().slice(0, 8)): Promise<{ id: string; slug: string }> => {
    const warehouse = await prisma.warehouse.create({
        data: {
            slug: `${QC_WAREHOUSE_PREFIX}${tag}`,
            name: `QC Incoming ${tag}`,
            type: ["RAW_MATERIAL"],
            stock_role: "QC_INCOMING",
            updated_by: "qc-fixture@test.local",
        },
        select: { id: true, slug: true },
    });
    return warehouse;
};

/** A receivable LOCAL PO (version 1) and one QC_INCOMING warehouse. */
export const seedQcContext = async (input: {
    ordered?: number[];
    category?: "LOCAL" | "IMPORT" | "FRAGRANCE";
} = {}): Promise<QcContext> => {
    const po = await seedOrderedPo({ version: 1, ordered_quantities: input.ordered ?? [100] });
    if (input.category && input.category !== "LOCAL") {
        const supplier = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { supplier_id: true } });
        await prisma.supplier.update({
            where: { id: supplier.supplier_id },
            data: input.category === "FRAGRANCE" ? { is_fragrance: true } : { source: "IMPORT" },
        });
    }
    const qcWarehouse = await seedQcWarehouse();
    return { po, qcWarehouse, destination: { id: po.warehouse_id, slug: po.warehouse_slug } };
};

export const KT_FG_PREFIX = "QCKT-FG-";

export const seedFgWarehouse = async (tag = crypto.randomUUID().slice(0, 8)): Promise<{ id: string; slug: string }> =>
    prisma.warehouse.create({
        data: { slug: `${QC_WAREHOUSE_PREFIX}fg-${tag}`, name: `FG ${tag}`, type: ["FINISH_GOODS"], updated_by: "qc-fixture@test.local" },
        select: { id: true, slug: true },
    });

/**
 * An FG-destination context (item master AC4): the receivable PO goes to an FG-only warehouse and every
 * PO item gets the FG role next to its RM role, so each is one dual-role item. `fgIds` holds the same ids as
 * `po.rm_ids`: the item that arrives is the item that lands in the FG warehouse.
 */
export const seedKtContext = async (input: { ordered?: number[] } = {}): Promise<QcContext & { fgIds: string[] }> => {
    const ctx = await seedQcContext({ ordered: input.ordered ?? [100] });
    for (const itemId of ctx.po.rm_ids) await prisma.finishGoodDetail.create({ data: { item_id: itemId } });
    const fgWarehouse = await seedFgWarehouse();
    await prisma.purchaseOrder.update({ where: { id: ctx.po.po_id }, data: { destination_warehouse_id: fgWarehouse.id } });
    return { ...ctx, destination: fgWarehouse, fgIds: [...ctx.po.rm_ids] };
};

/** AC19: FG-only items bought through an FG warehouse PO: the RM role row of every PO item is dropped. */
export const seedFgOnlyContext = async (input: { ordered?: number[] } = {}): Promise<QcContext & { fgIds: string[] }> => {
    const ctx = await seedKtContext(input);
    await prisma.rawMaterialDetail.deleteMany({ where: { item_id: { in: ctx.po.rm_ids } } });
    return ctx;
};

/** Removes QC rows, the stock rows of the fixture items, the receipt fixtures, and the QC warehouses. */
export const cleanupQcIncoming = async (): Promise<void> => {
    await cleanupQcRows();
    const items = await prisma.item.findMany({ where: { sku: { startsWith: RECEIPT_PREFIX } }, select: { id: true } });
    const itemIds = items.map(({ id }) => id);
    // Receipt items link the QC HOLD movements; delete them before the movements.
    await prisma.purchaseReceiptItem.deleteMany({ where: { receipt: { po: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } } } } });
    await prisma.stockMovement.deleteMany({ where: { entity_id: { in: itemIds }, correction_of_id: { not: null } } });
    await prisma.stockMovement.deleteMany({ where: { entity_id: { in: itemIds } } });
    await prisma.itemStock.deleteMany({ where: { item_id: { in: itemIds } } });
    await cleanupReceiptFixtures();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: QC_WAREHOUSE_PREFIX } } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: ["qc-system@test.local", "qc-staff@test.local", "superadmin@test.local", "staff@test.local"] } } });
};

export const createInput = (ctx: QcContext, overrides: Partial<{
    sj_number: string;
    sj_date: string;
    qc_warehouse_slug: string;
    destination_warehouse_slug: string;
    expected_po_version: number;
    idempotency_key: string;
    notes: string;
    items: Array<{ po_item_slug: string; sj_qty: number }>;
}> = {}) => ({
    po_slug: ctx.po.po_slug,
    expected_po_version: overrides.expected_po_version ?? ctx.po.version,
    idempotency_key: overrides.idempotency_key ?? crypto.randomUUID(),
    sj_number: overrides.sj_number ?? `SJ-${crypto.randomUUID().slice(0, 6)}`,
    sj_date: overrides.sj_date ?? jakartaDate(),
    qc_warehouse_slug: overrides.qc_warehouse_slug ?? ctx.qcWarehouse.slug,
    ...(overrides.destination_warehouse_slug !== undefined && { destination_warehouse_slug: overrides.destination_warehouse_slug }),
    ...(overrides.notes !== undefined && { notes: overrides.notes }),
    items: overrides.items ?? ctx.po.po_item_slugs.map((slug) => ({ po_item_slug: slug, sj_qty: 60 })),
});

export const jakartaDate = (offsetDays = 0): string => {
    const now = new Date(Date.now() + offsetDays * 86_400_000);
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
};

/** Current condition balance of one item at one location and period (null when no row exists). */
export const balanceOf = async (itemId: string, locationId: string, condition: "GOOD" | "HOLD" | "REJECT", period: Date): Promise<number | null> => {
    const row = await prisma.itemStock.findUnique({
        where: { item_stock_period_unique: { item_id: itemId, location_id: locationId, stock_condition: condition, period_month: period } },
        select: { qty: true },
    });
    return row ? Number(row.qty) : null;
};

export const jakartaPeriod = (value = jakartaDate()): Date => new Date(`${value.slice(0, 7)}-01T00:00:00.000Z`);

export const decimal = (value: number) => new Prisma.Decimal(value);
