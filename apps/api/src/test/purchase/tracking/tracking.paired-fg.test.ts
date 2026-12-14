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

const poItemSlug = async (po: TrackingPoFixture, index: number): Promise<string> =>
    (await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.po_item_ids[index]! }, select: { slug: true } })).slug;

// S4-1 (BR18, N8): the detail items of an item PO carry no `paired_fg`: the two detail tests of this file are retired, and
// `tracking.item-lines.test.ts` proves that no tracking item, shipment item, or production row sends an RM field. An old-row PO is
// hidden from the detail (BR3). The shipment item of an old row keeps `paired_fg` on the legacy path (the old QC flow, until S12).
describe("BR13: shipment items of an old-row PO carry the paired FG (legacy path)", () => {
    test("BR13: the shipment item of a Kertas Tester shows its paired FG; a normal RM shows null", async () => {
        const po = await seedTrackingPo({ quantities: [100, 200] });
        const fg = await pairRm(po, 0);
        await seedShipment(po, { shipped_on: new Date("2026-12-01T00:00:00.000Z"), items: [{ index: 0, qty: 10 }, { index: 1, qty: 20 }] });
        const kertas = await poItemSlug(po, 0);
        const normal = await poItemSlug(po, 1);

        const shipments = await trackingService.listShipments(po.po_slug, { page: 1, take: 25 }, TRACKING_READER, NOW);
        const items = shipments.items[0]!.items;

        expect(items.find((item) => item.po_item_slug === kertas)?.paired_fg).toEqual({ slug: fg.slug, name: fg.name });
        expect(items.find((item) => item.po_item_slug === normal)?.paired_fg).toBeNull();
    });
});
