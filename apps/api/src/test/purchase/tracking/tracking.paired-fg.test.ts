import { afterEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";
import { cleanupTracking, seedShipment, seedTrackingPo, TRACKING_READER, type LegacyTrackingPoFixture as TrackingPoFixture } from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.paired-fg.test.ts
// BR13 (part B): the detail items and the shipment items carry `paired_fg` ({ slug, name } of the active paired FG of
// the item RM, null otherwise). The value comes from the existing item select, so no extra query per row.
const FG_PREFIX = "tpfg-";
const NOW = new Date("2026-12-10T03:00:00.000Z");

afterEach(async () => {
    await cleanupTracking();
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: FG_PREFIX } } });
});

// A Kertas Tester: the RM at `index` of the PO gets an FG pair (handover-to-fg BR2, 1:1).
const pairRm = async (po: TrackingPoFixture, index: number, over: { deleted?: boolean } = {}) => {
    const tag = crypto.randomUUID().slice(0, 8);
    const fg = await prisma.finishGood.create({
        data: {
            code: `${FG_PREFIX}${tag}`,
            slug: `${FG_PREFIX}${tag}`,
            name: `Kertas Tester ${tag}`,
            status: "ACTIVE",
            updated_by: "paired-fg-fixture@test.local",
            deleted_at: over.deleted ? new Date() : null,
        },
    });
    await prisma.rawMaterial.update({
        where: { id: po.rm_ids[index]! },
        data: { unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id },
    });
    return fg;
};

// S4-1 (BR18, N8): the detail items of an item PO carry no `paired_fg`: the two detail tests of this file are retired, and
// `tracking.item-lines.test.ts` proves that no tracking item, shipment item, or production row sends an RM field. An old-row PO is
// hidden from the detail, the shipment reads, and the journal (BR3, N14): the `paired_fg` of an old shipment item has no reader left.
describe("BR13: the shipment read of an old-row PO with a paired FG (BR3, N14)", () => {
    test("a Kertas Tester shipment of an old-row PO answers 404 on the list and the single read", async () => {
        const po = await seedTrackingPo({ quantities: [100, 200] });
        await pairRm(po, 0);
        const shipment = await seedShipment(po, { shipped_on: new Date("2026-12-01T00:00:00.000Z"), items: [{ index: 0, qty: 10 }, { index: 1, qty: 20 }] });

        await expect(trackingService.listShipments(po.po_slug, { page: 1, take: 25 }, TRACKING_READER, NOW)).rejects.toMatchObject({ statusCode: 404 });
        await expect(trackingService.getShipment(po.po_slug, shipment.slug, TRACKING_READER, NOW)).rejects.toMatchObject({ statusCode: 404 });
    });
});
