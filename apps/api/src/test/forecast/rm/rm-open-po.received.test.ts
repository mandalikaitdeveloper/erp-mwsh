import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadLiveStockOfItems } from "../../../modules/application/forecast/internal/forecast.stock.shared.js";
import { fetchItemOpenPoQuantityMap } from "../../../modules/application/forecast/rm/internal/rm-open-po.shared.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { cleanupDirectScenario } from "../../qc/incoming/incoming.direct.fixture.js";
import { fakeS3Storage, SYSTEM_ACTOR } from "../../qc/incoming/incoming.fixture.js";
import { receiveAtQc, seedItemQcContext, shipToQc, type ItemQcContext } from "../../qc/qc-item.fixture.js";

// README purchase/qc arrival-document BR6 (forecast Open PO excludes the physically received, uncounted quantity)
// with AC15-AC17, on ITEM rows (S4-2b T19). The RM Recommendation read moved to items, so the rules are asserted on the
// units that carry them: fetchItemOpenPoQuantityMap (Open PO, BR17) and loadLiveStockOfItems (stock). The "Di QC" figure is
// retired with its rule (BR37, L234): GOOD at the QC Warehouse counts in the total stock, and no "Di QC" field exists.
// AC18 (monthly Open PO) is dropped: the monthly Open PO no longer exists on staging.
fakeS3Storage();
beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

/** The Open PO (total outstanding, item unit) and the stock of the item of line 0 (live GOOD over the live Warehouses). */
const readItem = async (ctx: ItemQcContext) => {
    const itemId = ctx.po.item_ids[0]!;
    const open = await fetchItemOpenPoQuantityMap(prisma, [itemId]);
    const stock = await loadLiveStockOfItems(prisma, [itemId]);
    return { open_po_quantity: open.get(itemId) ?? 0, stock_quantity: stock.get(itemId) ?? 0 };
};

describe("AC15: a received, uncounted quantity leaves the forecast Open PO (BR6)", () => {
    test("AC15: PO-A with 60 received by Terima Fisik and not counted gives Open 40, stock 60", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const created = await shipToQc(ctx, 60);
        await receiveAtQc(ctx, created.slug, [{ qty: 60 }]);

        const item = await readItem(ctx);

        expect(item.open_po_quantity).toBe(40);
        expect(item.stock_quantity).toBe(60);
    });
});

describe("AC16: the QC count moves the quantity from stock to Open PO (BR6)", () => {
    test("AC16: QC counts 58 of the 60 received, before the QC decision: Open 42, stock 58", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const created = await shipToQc(ctx, 60);
        const received = await receiveAtQc(ctx, created.slug, [{ qty: 60 }]);
        const lot = received.items![0]!.lots[0]!;
        await incomingService.recordCounts(created.slug, {
            expected_version: received.version, expected_po_version: received.po.version, idempotency_key: crypto.randomUUID(),
            count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: false, actual_qty: 58, reason: "Kurang 2 saat hitung" }],
        }, SYSTEM_ACTOR);

        const item = await readItem(ctx);

        expect(item.open_po_quantity).toBe(42);
        expect(item.stock_quantity).toBe(58);
    });
});

describe("AC17: an arrived shipment that is not received yet stays in Open PO (BR6)", () => {
    test("AC17: SH-01 shipped and not received gives Open 100 and stock 0", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        await shipToQc(ctx, 100);

        const item = await readItem(ctx);

        expect(item.open_po_quantity).toBe(100);
        expect(item.stock_quantity).toBe(0);
    });
});

describe("AC14 (Open PO part): a count below the received quantity raises Open PO in the item unit (BR14, BR17)", () => {
    test("AC14: 3 ROLL received (1 ROLL = 500 PCS), QC counts 2.9 ROLL: stock 1,450 and Open PO 50", async () => {
        const ctx = await seedItemQcContext({ ordered: [3], lines: [{ unit: "ROLL", ratio: 500, item_unit: "PCS" }] });
        const created = await shipToQc(ctx, 3);
        const received = await receiveAtQc(ctx, created.slug, [{ qty: 3 }]);
        const before = await readItem(ctx);
        const lot = received.items![0]!.lots[0]!;

        await incomingService.recordCounts(created.slug, {
            expected_version: received.version, expected_po_version: received.po.version, idempotency_key: crypto.randomUUID(),
            count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: false, actual_qty: 2.9, reason: "Kurang 0.1 ROLL" }],
        }, SYSTEM_ACTOR);
        const after = await readItem(ctx);

        expect(before).toEqual({ open_po_quantity: 0, stock_quantity: 1500 });
        expect(after).toEqual({ open_po_quantity: 50, stock_quantity: 1450 });
    });
});
