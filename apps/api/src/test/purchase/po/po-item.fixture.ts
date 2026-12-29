import type { SupplierCurrency } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { itemPlanningFixture } from "../../forecast/rm/fixtures/item-planning.fixture.js";
import { releaseUnitsOf } from "../../forecast/sign-off/sign-off.fixtures.js";

// Fixture of the PO draft suites on items (S4-1 plan T9): RM and FG items with a unit conversion, a supplier
// with its `item_suppliers` link, and an APPROVED item Work Order. Every row carries the suite prefix (SKU and
// supplier code), so `cleanup` is scoped. Test code only.
export const PO_ITEM_ACTOR = "po-item-fixture@test.local";

export type PoItemRef = { id: string; sku: string; unitId: number };
export type PoItemFixture =ReturnType<typeof poItemFixture>;

export function poItemFixture(prefix: string) {
    const upper = prefix.toUpperCase();
    const planning = itemPlanningFixture(prefix);
    const slugOf = (value: string): string => `${prefix}${value}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");

    /** A supplier whose code and slug carry the prefix; `cleanup` removes it with its POs. */
    async function createSupplier(suffix: string, currency: SupplierCurrency = "IDR") {
        return prisma.supplier.create({
            data: { code: `${upper}S-${suffix}`, slug: slugOf(`supplier-${suffix}`), name: `${upper}S ${suffix}`, source: "LOCAL", currency, updated_by: PO_ITEM_ACTOR },
        });
    }

    /** The `item_suppliers` row of an item at a supplier: the master price of BR12. */
    async function linkSupplier(itemId: string, supplierId: number, unitPrice: number, currency: SupplierCurrency = "IDR") {
        // An item with supplier rows needs exactly one preferred row (item suppliers BR4): the first link is it.
        const preferred = (await prisma.itemSupplier.count({ where: { item_id: itemId } })) === 0;
        return prisma.itemSupplier.create({
            data: { item_id: itemId, supplier_id: supplierId, unit_price: unitPrice, currency, lead_time: 7, is_preferred: preferred },
        });
    }

    /** An APPROVED General item Work Order in a released legacy unit (`releaseUnitsOf` writes the legacy row, BR20), ready for a PO allocation. */
    async function createWorkOrder(itemId: string, month: number, year: number, quantity: number) {
        const order = await prisma.rMWorkOrder.create({
            data: { item_id: itemId, item_type: "RM", month, year, quantity, status: "APPROVED", approved_by: PO_ITEM_ACTOR, approved_at: new Date(), created_by: PO_ITEM_ACTOR },
        });
        await releaseUnitsOf([order.id]);
        return order;
    }

    /** An RM item in the item unit (default KG) without a conversion; `sku` must start with the suite prefix. */
    async function createItem(sku: string, unit = "KG"): Promise<PoItemRef> {
        const rm = await planning.createRm({ sku, unit });
        const row = await prisma.item.findUniqueOrThrow({ where: { id: rm.id }, select: { unit_id: true } });
        return { id: rm.id, sku: rm.sku, unitId: row.unit_id };
    }

    /** A request line on an item in its item unit: the item-draft form of the old `rm_slug` line. */
    function itemLine<T extends Record<string, unknown>>(item: PoItemRef, fields: T) {
        return { item_id: item.id, unit_id: item.unitId, ...fields };
    }

    /** Deletes the PO rows of the prefixed suppliers first (Restrict FKs), then the item fixture. */
    async function cleanup(): Promise<void> {
        const mine = { supplier: { code: { startsWith: `${upper}S-` } } };
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order: mine } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order: mine } });
        await prisma.notification.deleteMany({ where: { po: mine } });
        await prisma.purchaseOrderPayment.deleteMany({ where: { po: mine } });
        await prisma.purchaseTrackingPoEta.deleteMany({ where: { po: mine } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po: mine } });
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mine } } });
        // T8: a tracking production left by a tracking suite restricts its PO line (batches first, they restrict the production).
        await prisma.purchaseTrackingProductionBatch.deleteMany({ where: { po: mine } });
        await prisma.purchaseTrackingProduction.deleteMany({ where: { po: mine } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po: mine } });
        await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po: mine } });
        // PU3: a revision of an amend restricts its PO (data.md → `purchase_order_revisions`).
        await prisma.purchaseOrderRevision.deleteMany({ where: { po: mine } });
        await prisma.purchaseOrder.deleteMany({ where: mine });
        await planning.cleanup();
        await prisma.loggingActivity.deleteMany({ where: { email: PO_ITEM_ACTOR } });
    }

    return { ...planning, createSupplier, linkSupplier, createWorkOrder, createItem, itemLine, cleanup };
}
