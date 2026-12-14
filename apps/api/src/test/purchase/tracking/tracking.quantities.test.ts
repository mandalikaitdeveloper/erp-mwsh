import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { loadSupplierCoverage } from "../../../lib/purchase-coverage/coverage.js";
import prisma from "../../../config/prisma.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { seedItemCountCorrection, seedItemReceipt } from "../po/po-item-qc.fixture.js";
import { cleanupTracking, day, seedItemTrackingPo, seedShipment, TRACKING_SYSTEM } from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.quantities.test.ts
// Receipt flow T5, AC20 and BR15 on an item PO (S4-1 T13): the Tracking detail shows the four quantities (Dikirim, Dalam QC,
// Diterima, Open) of the one coverage source. The QC receive and count services of item lines are S4-2, so the rows are direct
// (`seedItemReceipt`, `seedItemCountCorrection`). The third read of the old test, the QC incoming detail, returns with S4-2.
beforeEach(cleanupTracking);
afterEach(cleanupTracking);

const FOUR = { shipped_qty: 600, in_qc_qty: 580, received_qty: 580, open_qty: 420 };

describe("AC20: the four quantities come from one coverage source", () => {
    test("after AC5 the Tracking detail shows Dikirim 600, Dalam QC 580, Diterima 580, Open 420, as the coverage rows say", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 600 }] });
        const receipt = await seedItemReceipt(po, { qty: 600 });
        await seedItemCountCorrection(po, receipt, 580);

        const tracking = await trackingService.detail(po.po_slug, TRACKING_SYSTEM);

        const item = tracking.items.find((entry) => entry.slug === po.po_item_slugs[0])!;
        expect({ shipped_qty: item.shipped_qty, in_qc_qty: item.in_qc_qty, received_qty: item.received_qty, open_qty: item.open_qty }).toEqual(FOUR);
        const [coverage] = await loadSupplierCoverage(prisma, [po.po_id]);
        expect({ in_qc_qty: coverage!.hold_qty.toNumber(), received_qty: coverage!.supplier_received_qty.toNumber(), open_qty: coverage!.open_qty.toNumber() })
            .toEqual({ in_qc_qty: FOUR.in_qc_qty, received_qty: FOUR.received_qty, open_qty: FOUR.open_qty });
    });

    test("the Tracking shipment items carry the arrival room: Open minus active arrivals minus received but uncounted", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const receipt = await seedItemReceipt(po, { qty: 600 });
        // Counted 590 of 600: Open = 1000 − 590; no active arrival and no uncounted receipt, so the room equals Open.
        await seedItemCountCorrection(po, receipt, 590);
        const pending = await seedShipment(po, { reference: "SJ-NEXT", items: [{ index: 0, qty: 100 }] });

        const shipment = await trackingService.getShipment(po.po_slug, pending.slug, TRACKING_SYSTEM);

        expect(shipment.items[0]!.arrival_room_qty).toBe(410);
    });
});
