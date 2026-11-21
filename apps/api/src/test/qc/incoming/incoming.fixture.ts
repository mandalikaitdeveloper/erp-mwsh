import { spyOn } from "bun:test";
import { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupReceiptFixtures, RECEIPT_PREFIX, seedOrderedPo, type OrderedPoFixture } from "../../purchase/receipt/receipt.fixtures.js";
import { cleanupQcRows } from "../qc.fixture.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";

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

/**
 * A Kertas Tester context: the receivable PO goes to an FG-only warehouse and every PO RM has a
 * paired FG (README handover-to-fg BR1, BR2). Returns the paired FG id per RM.
 */
export const seedKtContext = async (input: { ordered?: number[] } = {}): Promise<QcContext & { fgIds: string[] }> => {
    const ctx = await seedQcContext({ ordered: input.ordered ?? [100] });
    const tag = crypto.randomUUID().slice(0, 8);
    const fgWarehouse = await prisma.warehouse.create({
        data: { slug: `${QC_WAREHOUSE_PREFIX}fg-${tag}`, name: `FG ${tag}`, type: ["FINISH_GOODS"], updated_by: "qc-fixture@test.local" },
        select: { id: true, slug: true },
    });
    const fgIds: string[] = [];
    for (const [index, rmId] of ctx.po.rm_ids.entries()) {
        const fg = await prisma.finishGood.create({
            data: { code: `${KT_FG_PREFIX}${tag}-${index}`, slug: `${KT_FG_PREFIX}${tag}-${index}`.toLowerCase(), name: `KT FG ${index}`, status: "ACTIVE", updated_by: "qc-fixture@test.local" },
            select: { id: true },
        });
        await prisma.rawMaterial.update({ where: { id: rmId }, data: { unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id } });
        fgIds.push(fg.id);
    }
    await prisma.purchaseOrder.update({ where: { id: ctx.po.po_id }, data: { destination_warehouse_id: fgWarehouse.id } });
    return { ...ctx, destination: fgWarehouse, fgIds };
};

/** Removes QC rows, the stock rows of the fixture RMs, the receipt fixtures, and the QC warehouses. */
export const cleanupQcIncoming = async (): Promise<void> => {
    await cleanupQcRows();
    const ktFgs = await prisma.finishGood.findMany({ where: { code: { startsWith: KT_FG_PREFIX } }, select: { id: true } });
    const ktFgIds = ktFgs.map(({ id }) => id);
    await prisma.stockMovement.deleteMany({ where: { entity_type: "FG", entity_id: { in: ktFgIds } } });
    await prisma.fGStock.deleteMany({ where: { fg_id: { in: ktFgIds } } });
    await prisma.rawMaterial.updateMany({ where: { paired_fg_id: { in: ktFgIds } }, data: { paired_fg_id: null } });
    const rms = await prisma.rawMaterial.findMany({ where: { barcode: { startsWith: RECEIPT_PREFIX } }, select: { id: true } });
    const rmIds = rms.map(({ id }) => id);
    // Receipt items link the QC HOLD movements; delete them before the movements.
    await prisma.purchaseReceiptItem.deleteMany({ where: { receipt: { po: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } } } } });
    await prisma.stockMovement.deleteMany({ where: { entity_type: "RM", entity_id: { in: rmIds }, correction_of_id: { not: null } } });
    await prisma.stockMovement.deleteMany({ where: { entity_type: "RM", entity_id: { in: rmIds } } });
    await prisma.rMStock.deleteMany({ where: { rm_id: { in: rmIds } } });
    await cleanupReceiptFixtures();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: QC_WAREHOUSE_PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { id: { in: ktFgIds } } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: ["qc-system@test.local", "qc-staff@test.local", "superadmin@test.local", "staff@test.local"] } } });
};

const isMocked = (fn: unknown): boolean => typeof fn === "function" && "mock" in fn;

/**
 * The create stores each Surat Jalan file through `src/lib/s3.ts` (plan note N3). This fake keeps a test off the network:
 * `putObject` and `deleteObject` do nothing. It installs itself when the fixture loads and again in `createInput`, so a
 * test file that restored its own spies still creates arrivals without S3. A test that asserts S3 calls spies on its own.
 */
export const fakeS3Storage = (): void => {
    if (!isMocked(s3Lib.putObject)) spyOn(s3Lib, "putObject").mockImplementation(async () => {});
    if (!isMocked(s3Lib.deleteObject)) spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
};
fakeS3Storage();

/** A small valid PDF; `variant` changes the bytes (and so the SHA-256) without changing the type. */
export const pdfFile = (name = "sj.pdf", variant = ""): File =>
    new File([new Uint8Array(Buffer.from(`%PDF-1.7\n1 0 obj\n<<>>\nendobj\n${variant}`))], name, { type: "application/pdf" });

export const createInput = (ctx: QcContext, overrides: Partial<{
    sj_number: string;
    sj_date: string;
    qc_warehouse_slug: string;
    destination_warehouse_slug: string;
    expected_po_version: number;
    idempotency_key: string;
    notes: string;
    items: Array<{ po_item_slug: string; sj_qty: number }>;
    sj_files: File[];
    packing_list_files: File[];
}> = {}) => {
    fakeS3Storage();
    return {
        // The default arrival holds one small Surat Jalan file (BR1); a test that needs another set passes its own files.
        sj_files: overrides.sj_files ?? [pdfFile()],
        ...(overrides.packing_list_files !== undefined && { packing_list_files: overrides.packing_list_files }),
        po_slug: ctx.po.po_slug,
        expected_po_version: overrides.expected_po_version ?? ctx.po.version,
        idempotency_key: overrides.idempotency_key ?? crypto.randomUUID(),
        sj_number: overrides.sj_number ?? `SJ-${crypto.randomUUID().slice(0, 6)}`,
        sj_date: overrides.sj_date ?? jakartaDate(),
        qc_warehouse_slug: overrides.qc_warehouse_slug ?? ctx.qcWarehouse.slug,
        ...(overrides.destination_warehouse_slug !== undefined && { destination_warehouse_slug: overrides.destination_warehouse_slug }),
        ...(overrides.notes !== undefined && { notes: overrides.notes }),
        items: overrides.items ?? ctx.po.po_item_slugs.map((slug) => ({ po_item_slug: slug, sj_qty: 60 })),
    };
};

export const jakartaDate = (offsetDays = 0): string => {
    const now = new Date(Date.now() + offsetDays * 86_400_000);
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
};

/** Current condition balance of one RM at one location and period (null when no row exists). */
export const balanceOf = async (rmId: string, locationId: string, condition: "GOOD" | "HOLD" | "REJECT", period: Date): Promise<number | null> => {
    const row = await prisma.rMStock.findUnique({
        where: { rm_stock_period_unique: { rm_id: rmId, location_id: locationId, stock_condition: condition, period_month: period } },
        select: { qty: true },
    });
    return row ? Number(row.qty) : null;
};

export const jakartaPeriod = (value = jakartaDate()): Date => new Date(`${value.slice(0, 7)}-01T00:00:00.000Z`);

export const decimal = (value: number) => new Prisma.Decimal(value);
