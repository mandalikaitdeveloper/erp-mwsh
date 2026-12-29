import { afterAll, afterEach, beforeEach, spyOn } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { approvePurchaseOrderData as approvePurchaseOrder, submitPurchaseOrderData as submitPurchaseOrder } from "../po-gate.fixture.js";
import { clearChargeChoices, completeDraftForGate } from "../po-gate.fixture.js";
import { createDraft } from "../../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { itemPlanningFixture } from "../../../forecast/rm/fixtures/item-planning.fixture.js";

export const ACTOR = "po-termdoc@test.local";
const itemFixture = itemPlanningFixture("PO-TDOC-");
// The RM item of the PO line (S4-1: a line buys an item) and its item unit.
const lineItem = { id: "", unitId: 0 };
export const system: RequestUser = { id: "po-termdoc-system", role: "superadmin", perms: [], is_system: true, email: ACTOR };
const state = { supplierId: 0, warehouseId: "" };
const today = new Date();
const poDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 11));

async function cleanup() {
    if (state.supplierId) {
        const where = { po: { supplier_id: state.supplierId } };
        // A first payment starts production (termin-tracking S2): its rows restrict the item delete.
        await prisma.purchaseTrackingChange.deleteMany({ where });
        await prisma.purchaseTrackingProductionBatch.deleteMany({ where });
        await prisma.purchaseTrackingProduction.deleteMany({ where });
        await prisma.purchaseOrderPaymentTermDocument.deleteMany({ where });
        await prisma.notification.deleteMany({ where });
        await prisma.purchaseOrderPayment.deleteMany({ where });
        await prisma.purchaseTrackingPoEta.deleteMany({ where });
        await prisma.purchaseOrderChange.deleteMany({ where });
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order: { supplier_id: state.supplierId } } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order: { supplier_id: state.supplierId } } });
        await prisma.purchaseOrderItem.deleteMany({ where });
        await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po: { supplier_id: state.supplierId } } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: state.supplierId } });
        await prisma.itemSupplier.deleteMany({ where: { supplier_id: state.supplierId } });
        await prisma.supplier.delete({ where: { id: state.supplierId } });
        state.supplierId = 0;
    }
    await itemFixture.cleanup();
    if (state.warehouseId) { await prisma.warehouse.deleteMany({ where: { id: state.warehouseId } }); state.warehouseId = ""; }
}

// The spies of the file that runs now. The approve of `orderedWithTerms` puts the signed document (PU3 BR2); the seed hides that put from the test.
let activeSpies: { putSpy: { mockClear(): unknown }; deleteSpy: { mockClear(): unknown } } | null = null;

/** Registers S3 spies (spyOn, file-scoped — not mock.module) and per-test fixtures for the calling test file. */
export function useTermDocumentFixture() {
    const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
    const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
    const presignSpy = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://s3.test/${key}`);
    activeSpies = { putSpy, deleteSpy };
    // The caller registers this at collection time, so the restore runs when the calling file ends (L617).
    afterAll(() => { putSpy.mockRestore(); deleteSpy.mockRestore(); presignSpy.mockRestore(); });
    beforeEach(async () => {
        await cleanup();
        putSpy.mockClear(); deleteSpy.mockClear(); presignSpy.mockClear();
        putSpy.mockImplementation(async () => {});
        const supplier = await prisma.supplier.create({ data: { code: "PO-TDOC-SUP", slug: "po-termdoc-supplier", name: "PO TermDoc Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR } });
        state.supplierId = supplier.id;
        const item = await itemFixture.createRm({ sku: "PO-TDOC-RM", unit: "PCS" });
        const { unit_id: unitId } = await prisma.item.findUniqueOrThrow({ where: { id: item.id }, select: { unit_id: true } });
        lineItem.id = item.id;
        lineItem.unitId = unitId;
        await prisma.itemSupplier.create({ data: { item_id: item.id, supplier_id: supplier.id, currency: supplier.currency, unit_price: 1000, is_preferred: true } });
        state.warehouseId = (await prisma.warehouse.create({ data: { slug: `po-termdoc-wh-${Date.now()}`, name: "PO TermDoc WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } })).id;
    });
    afterEach(cleanup);
    return { putSpy, deleteSpy, presignSpy };
}

export async function orderedWithTerms() {
    const draft = await createDraft({
        supplier_slug: "po-termdoc-supplier", po_date: poDate,
        items: [{ item_id: lineItem.id, unit_id: lineItem.unitId, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        payment_terms: [{ percent_of_total: 50, due_date: new Date("2026-12-01T00:00:00.000Z") }, { percent_of_total: 50, due_date: new Date("2027-01-01T00:00:00.000Z") }],
    }, system, undefined, ACTOR);
    await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: state.warehouseId } });
    await completeDraftForGate(draft.slug);
    const submitted = await submitPurchaseOrder(draft.slug, { expected_version: draft.version }, system, ACTOR);
    const approved = await approvePurchaseOrder(draft.slug, { expected_version: submitted.version, expected_exchange_rate_history_id: null }, system, `${ACTOR}.approver`);
    await clearChargeChoices(draft.slug);
    activeSpies?.putSpy.mockClear();
    activeSpies?.deleteSpy.mockClear();
    const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po: { slug: draft.slug } }, orderBy: { sort_order: "asc" } });
    const id = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug } })).id;
    return { slug: draft.slug, id, version: approved.version, terms };
}
