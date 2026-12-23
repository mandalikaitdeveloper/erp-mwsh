import { afterAll, mock, spyOn } from "bun:test";
import { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import type { RequestUser } from "../../../types/index.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import type { ArrivalFilesInput } from "../../../modules/application/qc/incoming/internal/incoming-arrival-files.shared.js";
import { seedShipment } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupReceiptFixtures, RECEIPT_PREFIX, seedOrderedPo, type OrderedPoFixture } from "../../purchase/receipt/receipt.fixtures.js";
import { cleanupQcRows } from "../qc.fixture.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { legacyRm, legacyRmStock, legacyStockMovement } from "../../fixtures/legacy-rows.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";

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
    PERMISSIONS.qc.incomingCount, PERMISSIONS.qc.incomingDecide, PERMISSIONS.qc.incomingRelease, PERMISSIONS.qc.incomingCorrect,
    PERMISSIONS.qc.incomingCancel,
];
// The QC category key opens the QC reads; the Purchase read key stays for the Purchase tracking calls that the fixtures make.
export const LOCAL_PURCHASE_KEYS = [PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReceive, PERMISSIONS.purchase.localReverse];

export type QcContext = {
    po: OrderedPoFixture;
    qcWarehouse: { id: string; slug: string };
    destination: { id: string; slug: string };
};

// Exactly one QC_INCOMING row can exist (BR35, warehouses_one_qc_incoming_key): every call returns that row.
// A test that needs a second QC Warehouse asserts the refusal instead (S4-2a T8).
export const seedQcWarehouse = async (): Promise<{ id: string; slug: string }> => ensureQcWarehouse();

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

/** Removes QC rows, the stock rows of the fixture RMs, the receipt fixtures, and the QC warehouses. */
export const cleanupQcIncoming = async (): Promise<void> => {
    await cleanupQcRows();
    // An arrival made by `createArrivalWithFile` leaves tracking rows on the PO; they go before the receipt fixtures delete the PO.
    const poFilter = { po: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } } };
    await prisma.purchaseTrackingChange.deleteMany({ where: poFilter });
    await prisma.purchaseTrackingShipmentItem.deleteMany({ where: poFilter });
    await prisma.purchaseTrackingShipment.deleteMany({ where: poFilter });
    // Receipt items link the stock movements of the receive (HOLD, and GOOD or FG of a DIRECT receive); delete them first.
    await prisma.purchaseReceiptItem.deleteMany({ where: { receipt: { po: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } } } } });
    const rms = await legacyRm.findMany({ where: { barcode: { startsWith: RECEIPT_PREFIX } }, select: { id: true } });
    const rmIds = rms.map(({ id }) => id);
    await legacyStockMovement.deleteMany({ where: { entity_type: "RM", entity_id: { in: rmIds }, correction_of_id: { not: null } } });
    await legacyStockMovement.deleteMany({ where: { entity_type: "RM", entity_id: { in: rmIds } } });
    await legacyRmStock.deleteMany({ where: { rm_id: { in: rmIds } } });
    await cleanupReceiptFixtures();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: QC_WAREHOUSE_PREFIX } } });
    // `qc-admin@test.local` is the real actor of the act-as log tests (incoming.internal-sj.receive and .replace).
    await prisma.loggingActivity.deleteMany({
        where: { email: { in: ["qc-system@test.local", "qc-staff@test.local", "superadmin@test.local", "staff@test.local", "qc-admin@test.local"] } },
    });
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
// The fake stays in place only for the file that imports this module. Without this restore, every later file of the
// same serial run (for example lib/s3.test.ts) would call the fake instead of the real putObject and deleteObject.
afterAll(() => mock.restore());

/** A small valid PDF; `variant` changes the bytes (and so the SHA-256) without changing the type. */
export const pdfFile = (name = "sj.pdf", variant = ""): File =>
    new File([new Uint8Array(Buffer.from(`%PDF-1.7\n1 0 obj\n<<>>\nendobj\n${variant}`))], name, { type: "application/pdf" });

/** The files of an arrival request: one small Packing List PDF, which the receive needs (final-decision BR24). The same `variant` gives the same SHA-256, so a replay test can repeat it. */
export const arrivalFiles = (variant = ""): ArrivalFilesInput => {
    // A test file that restored its own spies still arrives without S3.
    fakeS3Storage();
    return { sj_files: [pdfFile("sj.pdf", `${variant}-sj`)], packing_list_files: [pdfFile("pl.pdf", variant)] };
};

const ARRIVAL_ACTOR: RequestUser = { id: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], email: "qc-system@test.local", is_system: true };

export type DocumentSave = {
    destination_warehouse_slug: string;
    delivery_note_number?: string | undefined;
    delivery_note_date?: string | undefined;
    /** Destination of single items (BR13): the quantities of the shipment stay. */
    destinations?: Array<{ po_item_slug: string; destination_warehouse_slug: string }> | undefined;
    actor?: RequestUser | undefined;
    files?: ArrivalFilesInput | undefined;
    idempotency_key?: string | undefined;
    shipped_on?: string | undefined;
};

/**
 * The shipment save that adds documents to a shipment (shipment-arrival BR2, BR3, N4): the one way a QC incoming exists after
 * the release. It reads the shipment revision, sends the destination, the SJ data, and the files through `updateShipment`,
 * and returns the saved shipment with `arrival.qc_incoming`, the shape the old arrival fixtures returned. A shipment without
 * a ship date gets today as its ship date (BR3). S3 stays faked. The ATA stays empty until `Terima Fisik` (BR16).
 */
export const saveShipmentDocuments = async (poSlug: string, shipmentSlug: string, input: DocumentSave) => {
    fakeS3Storage();
    const row = await prisma.purchaseTrackingShipment.findFirstOrThrow({
        where: { slug: shipmentSlug, po: { slug: poSlug } },
        select: { revision: true, shipped_on: true, items: { select: { quantity: true, po_item: { select: { slug: true } } } } },
    });
    const destinationOf = new Map((input.destinations ?? []).map((entry) => [entry.po_item_slug, entry.destination_warehouse_slug]));
    const { shipment } = await trackingService.updateShipment(poSlug, shipmentSlug, {
        idempotency_key: input.idempotency_key ?? crypto.randomUUID(),
        expected_revision: row.revision,
        destination_warehouse_slug: input.destination_warehouse_slug,
        ...(input.delivery_note_number !== undefined && { delivery_note_number: input.delivery_note_number }),
        ...(input.delivery_note_date !== undefined && { delivery_note_date: input.delivery_note_date }),
        ...(destinationOf.size > 0 && {
            items: row.items.map((item) => ({
                po_item_slug: item.po_item.slug,
                quantity: Number(item.quantity),
                ...(destinationOf.has(item.po_item.slug) && { destination_warehouse_slug: destinationOf.get(item.po_item.slug)! }),
            })),
        }),
    }, input.actor ?? ARRIVAL_ACTOR, undefined, input.files ?? arrivalFiles());
    if (!shipment.qc_incoming) throw new Error("The shipment save created no incoming");
    return { shipment, arrival: { qc_incoming: shipment.qc_incoming } };
};

/**
 * An incoming WITH a Surat Jalan file, made through the shipment save (plan N4): one shipment of `qty` per PO item, then
 * `saveShipmentDocuments` with S3 faked. The LEGACY incoming create service is gone (S4-2b T20, BR12).
 */
export const createArrivalWithFile = async (
    ctx: { po: Pick<QcContext["po"], "po_id" | "po_slug" | "po_item_ids" | "po_item_slugs">; destination: { slug: string } },
    over: {
        delivery_note_number?: string; qty?: number; files?: ArrivalFilesInput; actor?: RequestUser; delivery_note_data?: false;
        destination_warehouse_slug?: string; items?: Array<{ po_item_slug: string; destination_warehouse_slug: string }>;
    } = {},
) => {
    fakeS3Storage();
    const poFixture = { ...ctx.po, category: "LOCAL" as const, supplier_slug: "", supplier_name: "" };
    const shipment = await seedShipment(poFixture, {
        reference: `SJ-SUP-${crypto.randomUUID().slice(0, 6)}`,
        shipped_on: new Date("2026-11-10T00:00:00.000Z"),
        items: ctx.po.po_item_ids.map((_id, index) => ({ index, qty: over.qty ?? 60 })),
    });
    // `delivery_note_data: false` is the Packing List only save of BR1 (no delivery note number, no delivery note date).
    const sjData = over.delivery_note_data === false ? {} : {
        delivery_note_number: over.delivery_note_number ?? `SJ-${crypto.randomUUID().slice(0, 6)}`,
        delivery_note_date: jakartaDate(),
    };
    const { arrival } = await saveShipmentDocuments(ctx.po.po_slug, shipment.slug, {
        destination_warehouse_slug: over.destination_warehouse_slug ?? ctx.destination.slug,
        ...(over.items && { destinations: over.items }),
        ...sjData,
        actor: over.actor,
        files: over.files,
    });
    // Old flow on purpose (BR20): the count and decision tests of this fixture keep the COUNT rule of a part A arrival.
    await prisma.qCIncoming.update({ where: { slug: arrival.qc_incoming.slug }, data: { coverage_rule: "COUNT" } });
    const incoming = await incomingService.detail(arrival.qc_incoming.slug, SYSTEM_ACTOR);
    return { incoming, shipment, arrival };
};

/** The body of the refused `POST /qc/incoming` (AB5). It reads only these context fields, so an item context (`qc-item.fixture.ts`) fits too. */
export type CreateInputContext = {
    po: Pick<QcContext["po"], "po_slug" | "version" | "po_item_slugs">;
    qcWarehouse: { slug: string };
    destination: { slug: string };
};

export const createInput = (ctx: CreateInputContext, overrides: Partial<{
    delivery_note_number: string;
    delivery_note_date: string;
    qc_warehouse_slug: string;
    destination_warehouse_slug: string;
    expected_po_version: number;
    idempotency_key: string;
    notes: string;
    items: Array<{ po_item_slug: string; delivery_note_qty: number }>;
}> = {}) => ({
    po_slug: ctx.po.po_slug,
    expected_po_version: overrides.expected_po_version ?? ctx.po.version,
    idempotency_key: overrides.idempotency_key ?? crypto.randomUUID(),
    delivery_note_number: overrides.delivery_note_number ?? `SJ-${crypto.randomUUID().slice(0, 6)}`,
    delivery_note_date: overrides.delivery_note_date ?? jakartaDate(),
    qc_warehouse_slug: overrides.qc_warehouse_slug ?? ctx.qcWarehouse.slug,
    // The PO has no destination (BR7); a LEGACY fixture incoming (BR12) holds the one the request names.
    destination_warehouse_slug: overrides.destination_warehouse_slug ?? ctx.destination.slug,
    ...(overrides.notes !== undefined && { notes: overrides.notes }),
    items: overrides.items ?? ctx.po.po_item_slugs.map((slug) => ({ po_item_slug: slug, delivery_note_qty: 60 })),
});

export const jakartaDate = (offsetDays = 0): string => {
    const now = new Date(Date.now() + offsetDays * 86_400_000);
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
};

export const jakartaPeriod = (value = jakartaDate()): Date => new Date(`${value.slice(0, 7)}-01T00:00:00.000Z`);

export const decimal = (value: number) => new Prisma.Decimal(value);
