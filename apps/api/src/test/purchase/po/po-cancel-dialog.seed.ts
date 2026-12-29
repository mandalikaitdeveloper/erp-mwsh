import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { cleanupCoverage } from "../../qc/incoming/incoming.coverage.fixture.js";
import { cleanupQcRows } from "../../qc/qc.fixture.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { releaseUnitsOf } from "../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture } from "./po-item.fixture.js";
import { seedItemAwaitingIncoming, seedItemReceipt, type ItemQcPo } from "./po-item-qc.fixture.js";

// D9 T21 (N17, DD6): the seed of the PO cancel dialog cases C1–C13, one PO each, with FIXED identities. The supplier, item,
// destination warehouse, units, line, work orders, and allocations carry ids, slugs, and names that depend only on the case
// number, so the raw PO detail of a case is the same on every run (the fixture file `po.cancel-dialog.fixture.json` holds it,
// and the web integration test T22 reads that file). The seed never calls `seedItemOrderedPo` or `seedCountPo`: their ids and
// names are random, and their `KG` snapshot is fixed to another unit (`po-item-qc.fixture.ts:43-66`, `tracking.fixture.ts:213-221`).
// Test code only.
export const CANCEL_DIALOG_PREFIX = "PCDLG-";
export const CANCEL_DIALOG_ACTOR = "po-cancel-dialog-seed@test.local";
const fixture = poItemFixture(CANCEL_DIALOG_PREFIX);
const slugPrefix = CANCEL_DIALOG_PREFIX.toLowerCase();

export type CaseId = "C1" | "C2" | "C3" | "C4" | "C5" | "C6" | "C7" | "C8" | "C9" | "C10" | "C11" | "C12" | "C13";
/** How the PO line is held back before the first step: an active Incoming (C11), or a COUNT lot received and not counted (C13, set by the test). */
export type LineHold = "NONE" | "ACTIVE_INCOMING_60" | "COUNT_LOT";

/** One line of one case. Every quantity is a plain number; `ordered` and `manual` are in the line unit, `allocated` in the item unit. */
export type CaseSpec = {
    id: CaseId;
    no: number;
    line_unit: "ROLL" | "PCS" | "KG" | "UNIT";
    item_unit: "PCS" | "KG";
    /** The frozen ratio `[n, d]`: the item-unit quantity of one line unit. */
    ratio: [number, number];
    ordered: number;
    manual: number;
    /** The allocated quantity of each work order, in the item unit, in the stable order (created_at). */
    allocations: number[];
    /** A quantity received and counted (a direct receipt of the coverage, line unit). */
    received?: number;
    hold: LineHold;
};

// The cases of N17. The numbers come from the README (AC1, AC7, AC8, AC12–AC15, AC26, AC32), never from the code.
export const CASES: Record<CaseId, CaseSpec> = {
    C1: { id: "C1", no: 1, line_unit: "ROLL", item_unit: "PCS", ratio: [100, 1], ordered: 3, manual: 1, allocations: [200], hold: "NONE" },
    C2: { id: "C2", no: 2, line_unit: "ROLL", item_unit: "PCS", ratio: [100, 1], ordered: 2, manual: 1, allocations: [100], hold: "NONE" },
    C3: { id: "C3", no: 3, line_unit: "ROLL", item_unit: "PCS", ratio: [100, 1], ordered: 2, manual: 1, allocations: [100], hold: "NONE" },
    C4: { id: "C4", no: 4, line_unit: "ROLL", item_unit: "KG", ratio: [1, 3], ordered: 3, manual: 0, allocations: [1], hold: "NONE" },
    C5: { id: "C5", no: 5, line_unit: "UNIT", item_unit: "KG", ratio: [1, 300], ordered: 3, manual: 0, allocations: [0.01], hold: "NONE" },
    C6: { id: "C6", no: 6, line_unit: "ROLL", item_unit: "KG", ratio: [1, 3], ordered: 3, manual: 0, allocations: [1], hold: "NONE" },
    C7: { id: "C7", no: 7, line_unit: "UNIT", item_unit: "KG", ratio: [3, 2], ordered: 0.02, manual: 0, allocations: [0.01, 0.01, 0.01], hold: "NONE" },
    C8: { id: "C8", no: 8, line_unit: "UNIT", item_unit: "KG", ratio: [10, 1], ordered: 0.02, manual: 0, allocations: [0.03, 0.08, 0.09], received: 0.01, hold: "NONE" },
    C9: { id: "C9", no: 9, line_unit: "UNIT", item_unit: "KG", ratio: [6, 1], ordered: 0.02, manual: 0, allocations: [0.02, 0.05, 0.05], received: 0.01, hold: "NONE" },
    C10: { id: "C10", no: 10, line_unit: "UNIT", item_unit: "KG", ratio: [5, 1], ordered: 0.02, manual: 0, allocations: [0.01, 0.01, 0.04, 0.04], received: 0.01, hold: "NONE" },
    C11: { id: "C11", no: 11, line_unit: "PCS", item_unit: "PCS", ratio: [1, 1], ordered: 100, manual: 0, allocations: [100], hold: "ACTIVE_INCOMING_60" },
    C12: { id: "C12", no: 12, line_unit: "KG", item_unit: "KG", ratio: [1, 1], ordered: 0.4, manual: 0.3, allocations: [0.1], hold: "NONE" },
    C13: { id: "C13", no: 13, line_unit: "PCS", item_unit: "PCS", ratio: [1, 1], ordered: 100, manual: 0, allocations: [100], hold: "COUNT_LOT" },
};
export const CASE_IDS = Object.keys(CASES) as CaseId[];

const pad = (no: number): string => String(no).padStart(2, "0");
/** The fixed identity block of a case (DD6): everything that the raw PO detail shows and depends on the case number only. */
export const identityOf = (spec: CaseSpec) => {
    const nn = pad(spec.no);
    return {
        supplier: { id: 9_310_000 + spec.no, code: `${CANCEL_DIALOG_PREFIX}S-${nn}`, slug: `${slugPrefix}supplier-${nn}`, name: `${CANCEL_DIALOG_PREFIX}Supplier ${nn}` },
        item: { id: `c0de1000-0000-4000-8000-0000000000${nn}`, sku: `${CANCEL_DIALOG_PREFIX}ITEM-${nn}`, name: `${CANCEL_DIALOG_PREFIX}Item ${nn}` },
        warehouse: { id: `c0de2000-0000-4000-8000-0000000000${nn}`, slug: `${slugPrefix}wh-${nn}`, name: `${CANCEL_DIALOG_PREFIX}Gudang ${nn}` },
        po: { id: `c0de3000-0000-4000-8000-0000000000${nn}`, slug: `${slugPrefix}po-${nn}`, number: `${CANCEL_DIALOG_PREFIX}C${nn}` },
        line: { id: `c0de4000-0000-4000-8000-0000000000${nn}`, slug: `${slugPrefix}line-${nn}` },
        lineUnit: { id: 9_311_000 + spec.no * 10 + 1, slug: `${slugPrefix}unit-line-${nn}`, name: spec.line_unit },
        itemUnit: { id: 9_311_000 + spec.no * 10 + 2, slug: `${slugPrefix}unit-item-${nn}`, name: spec.item_unit },
        workOrderIds: spec.allocations.map((_qty, index) => 9_320_000 + spec.no * 10 + index + 1),
        allocationIds: spec.allocations.map((_qty, index) => `${slugPrefix}alloc-${nn}-${index + 1}`),
    };
};

/** What a test needs of a seeded case: the PO, its line, the work orders, the allocations, and the coverage helper shape. */
export type SeededCase = {
    spec: CaseSpec;
    po_id: string;
    po_slug: string;
    po_number: string;
    po_item_ids: string[];
    po_item_slugs: string[];
    item_ids: string[];
    warehouse_id: string;
    qc_warehouse_id: string;
    version: number;
    work_order_ids: number[];
    allocation_ids: string[];
};

const SEED_DATE = new Date("2026-12-01T00:00:00.000Z");
const WORK_ORDER_QUANTITY = 1000;
const WORK_ORDER_YEAR = 2026;

/** The unit row of a case with a fixed id; the name is the plain unit name that the raw detail shows. */
const ensureUnit = async (unit: { id: number; slug: string; name: string }): Promise<void> => {
    await prisma.unit.upsert({ where: { id: unit.id }, create: unit, update: {} });
};

/** The item category of the cancel dialog seed (one row, removed by the item fixture cleanup: slug prefix `pcdlg-kategori-`). */
const ensureCategory = async (): Promise<number> => {
    const slug = `${slugPrefix}kategori-rm`;
    return (await prisma.itemCategory.upsert({ where: { slug }, create: { slug, name: `${CANCEL_DIALOG_PREFIX}KATEGORI-RM` }, update: {} })).id;
};

/** One ORDERED item PO of a case with fixed identities; see the header comment. Nothing random reaches the PO detail. */
export const seedCancelDialogCase = async (id: CaseId): Promise<SeededCase> => {
    const spec = CASES[id];
    const ident = identityOf(spec);
    await ensureUnit(ident.lineUnit);
    await ensureUnit(ident.itemUnit);
    const supplier = await prisma.supplier.create({
        data: { id: ident.supplier.id, code: ident.supplier.code, slug: ident.supplier.slug, name: ident.supplier.name, source: "LOCAL", currency: "IDR", updated_by: CANCEL_DIALOG_ACTOR },
    });
    const warehouse = await prisma.warehouse.create({ data: { id: ident.warehouse.id, slug: ident.warehouse.slug, name: ident.warehouse.name, type: ["RAW_MATERIAL"], updated_by: CANCEL_DIALOG_ACTOR } });
    const qcWarehouse = await ensureQcWarehouse();
    const item = await prisma.item.create({
        data: { id: ident.item.id, sku: ident.item.sku, type: "RM", name: ident.item.name, category_id: await ensureCategory(), unit_id: ident.itemUnit.id, updated_by: CANCEL_DIALOG_ACTOR },
        select: { id: true, sku: true },
    });
    await fixture.linkSupplier(item.id, supplier.id, 1000);
    const total = spec.ordered * 1000;
    const po = await prisma.purchaseOrder.create({
        data: {
            id: ident.po.id, slug: ident.po.slug, po_number: ident.po.number, supplier_id: supplier.id, destination_warehouse_id: warehouse.id,
            source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: 1, version: 1, po_date: SEED_DATE,
            total_amount: total, total_amount_idr: total, supplier_payable_amount: total, supplier_payable_amount_idr: total,
            created_by: CANCEL_DIALOG_ACTOR, updated_by: CANCEL_DIALOG_ACTOR, ordered_by: CANCEL_DIALOG_ACTOR, ordered_at: SEED_DATE,
        },
    });
    const line = await prisma.purchaseOrderItem.create({
        data: {
            id: ident.line.id, slug: ident.line.slug, po_id: po.id, item_id: item.id, item_type: "RM", unit_id: ident.lineUnit.id,
            item_unit_ratio_n: spec.ratio[0], item_unit_ratio_d: spec.ratio[1], rm_code_snapshot: item.sku, rm_name_snapshot: ident.item.name, rm_uom_snapshot: spec.line_unit,
            ordered_qty: spec.ordered, cancelled_qty: 0, manual_qty: spec.manual, unit_price: 1000,
        },
    });
    const workOrderIds: number[] = [];
    const allocationIds: string[] = [];
    for (const [index, allocated] of spec.allocations.entries()) {
        const workOrderId = ident.workOrderIds[index]!;
        const order = await prisma.rMWorkOrder.create({
            data: {
                id: workOrderId, item_id: item.id, item_type: "RM", month: index + 1, year: WORK_ORDER_YEAR, quantity: WORK_ORDER_QUANTITY, status: "APPROVED",
                approved_by: CANCEL_DIALOG_ACTOR, approved_at: SEED_DATE, created_by: CANCEL_DIALOG_ACTOR,
            },
        });
        await releaseUnitsOf([order.id]);
        // An explicit `created_at` makes the stable order (BR8) the order of the list, whatever the insert speed.
        const allocation = await prisma.pOWorkOrderAllocation.create({
            data: {
                id: ident.allocationIds[index]!, work_order_id: order.id, po_item_id: line.id, allocated_qty: allocated, cancelled_qty: 0, cancelled_line_qty: 0,
                created_by: CANCEL_DIALOG_ACTOR, created_at: new Date(SEED_DATE.getTime() + index * 1000),
            },
        });
        workOrderIds.push(order.id);
        allocationIds.push(allocation.id);
    }
    const base: SeededCase = {
        spec, po_id: po.id, po_slug: po.slug, po_number: po.po_number!, po_item_ids: [line.id], po_item_slugs: [line.slug], item_ids: [item.id],
        warehouse_id: warehouse.id, qc_warehouse_id: qcWarehouse.id, version: po.version, work_order_ids: workOrderIds, allocation_ids: allocationIds,
    };
    const itemQcPo: ItemQcPo = { po_id: po.id, po_slug: po.slug, po_number: po.po_number!, po_item_ids: [line.id], po_item_slugs: [line.slug], item_ids: [item.id], warehouse_id: warehouse.id, qc_warehouse_id: qcWarehouse.id, version: po.version };
    if (spec.received !== undefined) {
        const receipt = await seedItemReceipt(itemQcPo, { qty: spec.received });
        return { ...base, version: receipt.po_version };
    }
    if (spec.hold === "ACTIVE_INCOMING_60") await seedItemAwaitingIncoming(itemQcPo, 60);
    return base;
};

/** The shape of a seeded case that the coverage helpers (`arriveShipmentOf`, `receivePhysical`) read. */
export const coverageShapeOf = (seeded: SeededCase) => ({ po_id: seeded.po_id, po_slug: seeded.po_slug, po_item_ids: seeded.po_item_ids, po_item_slugs: seeded.po_item_slugs });

/**
 * Removes every row of the seeded POs, children before parents: QC rows, tracking shipments, receipts and their item ledger rows,
 * then the PO rows, items, suppliers, warehouses, and units of the prefix (the item fixture cleanup).
 */
export const cleanupCancelDialogCases = async (): Promise<void> => {
    await cleanupQcRows();
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { code: { startsWith: `${CANCEL_DIALOG_PREFIX}S-` } } }, select: { id: true, slug: true } });
    const poIds = pos.map(({ id }) => id);
    if (poIds.length > 0) {
        const inPos = { in: poIds };
        const itemIds = (await prisma.purchaseOrderItem.findMany({ where: { po_id: inPos, item_id: { not: null } }, select: { item_id: true } })).flatMap(({ item_id }) => (item_id === null ? [] : [item_id]));
        await prisma.loggingActivity.deleteMany({ where: { OR: pos.map(({ slug }) => ({ description: { contains: slug } })) } });
        await prisma.purchaseOrderRevision.deleteMany({ where: { po_id: inPos } });
        await prisma.purchaseTrackingChange.deleteMany({ where: { po_id: inPos } });
        await prisma.purchaseTrackingShipmentItem.deleteMany({ where: { po_id: inPos } });
        await prisma.purchaseTrackingShipment.deleteMany({ where: { po_id: inPos } });
        await prisma.purchaseTrackingPoRemark.deleteMany({ where: { po_id: inPos } });
        await prisma.purchaseReceiptItem.deleteMany({ where: { po_id: inPos } });
        // The item receive of QC posts ledger movements that the receipt items linked; they go after the links.
        await prisma.itemStockMovement.deleteMany({ where: { item_id: { in: itemIds } } });
        await prisma.itemStockBalance.deleteMany({ where: { item_id: { in: itemIds } } });
        await prisma.purchaseReceipt.deleteMany({ where: { po_id: inPos } });
    }
    await fixture.cleanup();
    await cleanupCoverage();
    await prisma.loggingActivity.deleteMany({ where: { email: CANCEL_DIALOG_ACTOR } });
};

/** The Decimal of a stored column as a plain number, for the readable asserts of the test. */
export const asNumber = (value: Prisma.Decimal): number => value.toNumber();
