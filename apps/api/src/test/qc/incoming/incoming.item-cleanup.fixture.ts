import prisma from "../../../config/prisma.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { cleanupTracking } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupShipping } from "../../purchase/tracking/tracking.shipping.fixture.js";
import { cleanupQcItemFixture } from "../qc-item.fixture.js";
import { cleanupQcRows } from "../qc.fixture.js";
import { cleanupQcIncoming } from "./incoming.fixture.js";
import { cleanupPlanIncoming } from "./incoming.sampling-plan.fixture.js";

/**
 * The cleanup order of an item incoming suite that starts from the shipment save (`shipToQc`): QC rows, tracking and shipping rows,
 * the item fixture warehouses, then Q again. The same order as the item suites of staging (S4-2b T11).
 */
export const cleanupItemIncoming = async (): Promise<void> => {
    await cleanupQcIncoming();
    await cleanupTracking();
    await cleanupShipping();
    await cleanupQcItemFixture();
    await ensureQcWarehouse();
};

/**
 * The cleanup of a suite that seeds both `seedPlanIncoming` lots (HOLD on the item ledger) and a `seedCountedItemLot` (tracking rows).
 * The tracking cleanup removes every item of the item PO fixture, so the ledger rows of the plan lots go first, after the QC rows and
 * the receipt items that link them. Then the tracking rows, then the plan rows.
 */
export const cleanupItemAndPlanIncoming = async (): Promise<void> => {
    const fixtureItems = { item: { sku: { startsWith: "PIQC-" } } };
    await cleanupQcRows();
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { po: { supplier: { code: { startsWith: "PIQC-S-" } } } } } });
    await prisma.itemStockMovement.deleteMany({ where: fixtureItems });
    await prisma.itemStockBalance.deleteMany({ where: fixtureItems });
    await cleanupItemIncoming();
    await cleanupPlanIncoming();
};
