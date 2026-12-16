import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import * as poService from "../../../modules/application/purchase/po/po.service.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { arriveShipmentOf, cleanupCoverage, countLot, incomingOf, receivePhysical, seedCountPo, seedCoverageWarehouse } from "../../qc/incoming/incoming.coverage.fixture.js";
import { countedAs } from "../../qc/incoming/incoming.count-body.fixture.js";
import { SYSTEM_ACTOR } from "../../qc/incoming/incoming.fixture.js";
import { seedShipment, TRACKING_SYSTEM } from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.quantities.test.ts
// Receipt flow T5, AC20 and BR15: the PO detail, the Tracking detail, and the QC incoming detail show the same four
// quantities (Dikirim, Dalam QC, Diterima, Open) from one coverage source.
beforeEach(cleanupCoverage);
afterEach(cleanupCoverage);

const FOUR = { shipped_qty: 600, in_qc_qty: 580, received_qty: 580, open_qty: 420 };

describe("lot-inspection BR27: the remainder cancel keeps the arrival room", () => {
    test("with a count surplus of 60 the cancel stops at Open 7.140, not at the shippable 7.200", async () => {
        const po = await seedCountPo(9000);
        const { incomingSlug } = await arriveShipmentOf(po, 1800, await seedCoverageWarehouse());
        await receivePhysical(po, incomingSlug, 1800);
        await countLot(incomingSlug, countedAs(1860, "Dua box lebih"));
        const cancel = async (qty: number) => poService.cancelPurchaseOrder(po.po_slug, {
            expected_version: (await poService.detail(po.po_slug, SYSTEM_ACTOR)).version, reason: "Sisa batal",
            cancellations: [{ item_slug: po.po_item_slugs[0]!, cancel_qty: qty, allocation_cancellations: [], manual_cancel_qty: qty }],
        }, SYSTEM_ACTOR, SYSTEM_ACTOR.email);

        await expect(cancel(7141)).rejects.toThrow("Qty pembatalan melebihi sisa outstanding");
        const cancelled = await cancel(7140);

        expect(cancelled.item_quantities?.[po.po_item_slugs[0]!]).toMatchObject({ received_qty: 1860, open_qty: 0 });
    });
});

describe("AC20: the four quantities are equal on the three reads", () => {
    test("after AC5 each read shows Dikirim 600, Dalam QC 580, Diterima 580, Open 420", async () => {
        const po = await seedCountPo(1000);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
        await receivePhysical(po, incomingSlug, 600);
        await countLot(incomingSlug, countedAs(580, "Kurang 20 saat hitung"));
        const itemSlug = po.po_item_slugs[0]!;

        const poDetail = await poService.detail(po.po_slug, SYSTEM_ACTOR);
        const tracking = await trackingService.detail(po.po_slug, TRACKING_SYSTEM);
        const qc = await incomingOf(incomingSlug);

        expect(poDetail.item_quantities?.[itemSlug]).toEqual(FOUR);
        const trackingItem = tracking.items.find((item) => item.slug === itemSlug)!;
        expect({
            shipped_qty: trackingItem.shipped_qty, in_qc_qty: trackingItem.in_qc_qty, received_qty: trackingItem.received_qty, open_qty: trackingItem.open_qty,
        }).toEqual(FOUR);
        expect(qc.items![0]!.po_coverage).toEqual(FOUR);
        expect(qc.coverage_rule).toBe("COUNT");
        expect(qc.shipment).toMatchObject({ po_slug: po.po_slug });
    });

    test("before the count Dalam QC is the physical receipt and Open is unchanged", async () => {
        const po = await seedCountPo(1000);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
        await receivePhysical(po, incomingSlug, 600);

        const poDetail = await poService.detail(po.po_slug, SYSTEM_ACTOR);
        const tracking = await trackingService.detail(po.po_slug, TRACKING_SYSTEM);
        const qc = await incomingOf(incomingSlug);

        const expected = { shipped_qty: 600, in_qc_qty: 600, received_qty: 0, open_qty: 1000 };
        expect(poDetail.item_quantities?.[po.po_item_slugs[0]!]).toEqual(expected);
        expect(tracking.items[0]).toMatchObject({ shipped_qty: 600, in_qc_qty: 600, received_qty: 0, open_qty: 1000 });
        expect(qc.items![0]!.po_coverage).toEqual(expected);
    });

    test("the Tracking shipment items carry the arrival room: Open minus active arrivals minus received but uncounted", async () => {
        const po = await seedCountPo(1000);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
        await receivePhysical(po, incomingSlug, 600);
        const pending = await seedShipment(po, { reference: "SJ-NEXT", items: [{ index: 0, qty: 100 }] });

        const shipment = await trackingService.getShipment(po.po_slug, pending.slug, TRACKING_SYSTEM);

        expect(shipment.items[0]!.arrival_room_qty).toBe(400);
    });
});
