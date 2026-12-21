import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { cleanupTracking } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupShipping } from "../../purchase/tracking/tracking.shipping.fixture.js";
import { cleanupQcItemFixture } from "../qc-item.fixture.js";
import { cleanupQcIncoming } from "./incoming.fixture.js";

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
