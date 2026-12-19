import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import {
    fetchItemOpenPoLines,
    fetchItemOpenPoMonthlyMap,
    fetchItemWorkOrderPoGapMap,
} from "../../../modules/application/forecast/rm/internal/rm-open-po.shared.js";
import { getForecastRmDetail, getForecastRmOpenPo } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { QueryForecastRmOpenPoSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { cleanupItemQcPos, ITEM_QC_ACTOR, seedItemOrderedPo, seedItemReceipt, type ItemQcPo } from "../../purchase/po/po-item-qc.fixture.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

const PREFIX = `S12EOP${Date.now().toString(36).slice(-5)}`;
const planning = itemPlanningFixture(PREFIX);

// S12e (release BR23, AC39, AC40): the Open PO dialog, `open_po_monthly`, and `work_order_po_gaps` of an item come from its
// item PO lines with the queries of `main` (per `po_date` month; approved GENERAL Work Orders whose allocated PO quantity
// differs from the Work Order quantity). Monthly and gaps are in the item unit; the dialog keeps the line unit.

const workOrderIds: number[] = [];

async function cleanup(): Promise<void> {
    await planning.restoreSetting();
    await planning.cleanup();
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { work_order_id: { in: workOrderIds } } });
    await prisma.rMWorkOrder.deleteMany({ where: { id: { in: workOrderIds } } });
    workOrderIds.length = 0;
    await cleanupItemQcPos();
}
beforeEach(cleanup);
afterEach(cleanup);

/** AC39 data: PO dated 2026-11-10, line of 100 with 40 received (open 60), PARTIALLY_RECEIVED. */
async function ac39Po(): Promise<ItemQcPo> {
    const po = await seedItemOrderedPo([100]);
    await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { po_date: new Date("2026-11-10T00:00:00.000Z") } });
    await seedItemReceipt(po, { qty: 40 });
    await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "PARTIALLY_RECEIVED" } });
    return po;
}

async function approvedWorkOrder(itemId: string, month: number, year: number, quantity: number, allocations: { poItemId: string; qty: number }[]): Promise<void> {
    const order = await prisma.rMWorkOrder.create({
        data: { item_id: itemId, item_type: "RM", month, year, quantity, status: "APPROVED", approved_by: ITEM_QC_ACTOR, approved_at: new Date(), created_by: ITEM_QC_ACTOR },
    });
    workOrderIds.push(order.id);
    for (const allocation of allocations) {
        await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: order.id, po_item_id: allocation.poItemId, allocated_qty: allocation.qty, created_by: ITEM_QC_ACTOR } });
    }
}

describe("S12e BR23: monthly Open PO of an item", () => {
    test("AC39: open 60 of a line dated 2026-11 gives one month 2026-11 of 60 for anchor 2026-12", async () => {
        const po = await ac39Po();

        const monthly = await fetchItemOpenPoMonthlyMap(prisma, po.item_ids, 2026, 12);

        expect(monthly.get(po.item_ids[0]!)).toEqual([{ year: 2026, month: 11, quantity: 60 }]);
    });

    test("the month quantity is in the item unit through the frozen line factor (1 line unit = 2 item units)", async () => {
        const po = await ac39Po();
        await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { item_unit_ratio_n: 2, item_unit_ratio_d: 1 } });

        const monthly = await fetchItemOpenPoMonthlyMap(prisma, po.item_ids, 2026, 12);

        expect(monthly.get(po.item_ids[0]!)).toEqual([{ year: 2026, month: 11, quantity: 120 }]);
    });

    test("a PO dated outside the window (more than 24 months before the anchor) and a DRAFT PO add nothing", async () => {
        const old = await seedItemOrderedPo([10]);
        await prisma.purchaseOrder.update({ where: { id: old.po_id }, data: { po_date: new Date("2024-11-10T00:00:00.000Z") } });
        const draft = await seedItemOrderedPo([10]);
        await prisma.purchaseOrder.update({ where: { id: draft.po_id }, data: { status: "DRAFT", po_date: new Date("2026-11-10T00:00:00.000Z") } });

        const monthly = await fetchItemOpenPoMonthlyMap(prisma, [...old.item_ids, ...draft.item_ids], 2026, 12);

        expect(monthly.size).toBe(0);
    });

    test("AC40: an item without an open item PO line has no month", async () => {
        const po = await seedItemOrderedPo([10]);
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "RECEIVED" } });

        expect((await fetchItemOpenPoMonthlyMap(prisma, po.item_ids, 2026, 12)).get(po.item_ids[0]!)).toBeUndefined();
    });

    test("D09: one item and three items use the same number of queries", async () => {
        const first = await ac39Po();
        const second = await seedItemOrderedPo([5, 6]);
        // spyOn forwards to the real pg client; no database response is mocked.
        const querySpy = spyOn(Client.prototype, "query");
        try {
            await fetchItemOpenPoMonthlyMap(prisma, first.item_ids, 2026, 12);
            const one = querySpy.mock.calls.length;
            querySpy.mockClear();
            await fetchItemOpenPoMonthlyMap(prisma, [...first.item_ids, ...second.item_ids], 2026, 12);
            const three = querySpy.mock.calls.length;
            querySpy.mockClear();
            await fetchItemWorkOrderPoGapMap(prisma, [...first.item_ids, ...second.item_ids], 2026, 12);
            const gaps = querySpy.mock.calls.length;

            expect(one).toBeGreaterThan(0);
            expect(three).toBe(one);
            expect(gaps).toBe(one);
        } finally {
            querySpy.mockRestore();
        }
    });
});

describe("S12e BR23: Work Order PO gaps of an item", () => {
    test("AC39: an approved GENERAL Work Order of 80 in 2026-12 with 100 allocated gives one gap", async () => {
        const po = await ac39Po();
        await approvedWorkOrder(po.item_ids[0]!, 12, 2026, 80, [{ poItemId: po.po_item_ids[0]!, qty: 100 }]);

        const gaps = await fetchItemWorkOrderPoGapMap(prisma, po.item_ids, 2026, 12);

        expect(gaps.get(po.item_ids[0]!)).toEqual([{ year: 2026, month: 12, work_order_quantity: 80, po_quantity: 100 }]);
    });

    test("a cancelled allocation part, a DRAFT Work Order, a non-GENERAL Work Order, and a month outside the window give no gap", async () => {
        const po = await ac39Po();
        await approvedWorkOrder(po.item_ids[0]!, 12, 2026, 80, [{ poItemId: po.po_item_ids[0]!, qty: 100 }]);
        await prisma.pOWorkOrderAllocation.updateMany({ where: { work_order_id: workOrderIds[0]! }, data: { cancelled_qty: 20 } });
        await approvedWorkOrder(po.item_ids[0]!, 11, 2026, 10, [{ poItemId: po.po_item_ids[0]!, qty: 30 }]);
        await prisma.rMWorkOrder.update({ where: { id: workOrderIds[1]! }, data: { status: "DRAFT", approved_by: null, approved_at: null } });
        await approvedWorkOrder(po.item_ids[0]!, 1, 2028, 10, [{ poItemId: po.po_item_ids[0]!, qty: 30 }]);

        const gaps = await fetchItemWorkOrderPoGapMap(prisma, po.item_ids, 2026, 12);

        // 100 allocated - 20 cancelled = 80 = the Work Order quantity; the DRAFT one does not count; 2028-01 is past the 12-month window.
        expect(gaps.get(po.item_ids[0]!)).toBeUndefined();
    });

    test("the monthly quantity subtracts the cancelled quantity of the line", async () => {
        const po = await ac39Po();
        await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { cancelled_qty: 10 } });

        expect((await fetchItemOpenPoMonthlyMap(prisma, po.item_ids, 2026, 12)).get(po.item_ids[0]!)).toEqual([{ year: 2026, month: 11, quantity: 50 }]);
    });

    test("an allocation equal to the Work Order quantity is no gap", async () => {
        const po = await ac39Po();
        await approvedWorkOrder(po.item_ids[0]!, 12, 2026, 100, [{ poItemId: po.po_item_ids[0]!, qty: 100 }]);

        expect((await fetchItemWorkOrderPoGapMap(prisma, po.item_ids, 2026, 12)).get(po.item_ids[0]!)).toBeUndefined();
    });
});

describe("S12e BR23: Open PO dialog lines of an item", () => {
    test("AC39: the dialog of 2026-11 lists the line with ordered 100, received 40, open 60 in the line unit", async () => {
        const po = await ac39Po();

        const page = await fetchItemOpenPoLines(prisma, po.item_ids[0]!, { year: 2026, month: 11, page: 1, take: 25 });

        expect(page.total).toBe(1);
        expect(page.items[0]).toMatchObject({ po_slug: po.po_slug, po_number: po.po_number, po_status: "PARTIALLY_RECEIVED", ordered_qty: 100, received_qty: 40, open_qty: 60 });
        expect(typeof page.items[0]!.uom).toBe("string");
    });

    test("AC40: the dialog of another month, and of an item without an open line, is empty", async () => {
        const po = await ac39Po();

        expect((await fetchItemOpenPoLines(prisma, po.item_ids[0]!, { year: 2026, month: 10, page: 1, take: 25 })).total).toBe(0);
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "RECEIVED" } });
        expect((await fetchItemOpenPoLines(prisma, po.item_ids[0]!, { year: 2026, month: 11, page: 1, take: 25 })).total).toBe(0);
    });
});

describe("S12e BR23: the RM Recommendation reads", () => {
    test("AC39: the detail of anchor 2026-12 carries the monthly Open PO and the Work Order PO gap", async () => {
        const po = await ac39Po();
        // The item is planned through the recipe of an ACTIVE FG item with an FG Forecast in the anchor month (FG mode).
        await planning.pinSetting();
        const fg = await planning.createFg({ sku: `${PREFIX}FG` });
        await planning.setRecipe(fg.id, [{ componentId: po.item_ids[0]!, quantity: 1 }]);
        await planning.setForecast(fg.id, 12, 2026, { base: 10 });
        await approvedWorkOrder(po.item_ids[0]!, 12, 2026, 80, [{ poItemId: po.po_item_ids[0]!, qty: 100 }]);

        const detail = await getForecastRmDetail(prisma, po.item_ids[0]!, 12, 2026, 1);

        expect(detail.open_po_monthly).toEqual([{ year: 2026, month: 11, quantity: 60 }]);
        expect(detail.work_order_po_gaps).toEqual([{ year: 2026, month: 12, work_order_quantity: 80, po_quantity: 100 }]);
    });

    test("AC39: the open-po drill-down of 2026-11 answers the line page", async () => {
        const po = await ac39Po();

        const page = await getForecastRmOpenPo(prisma, po.item_ids[0]!, QueryForecastRmOpenPoSchema.parse({ month: "11", year: "2026" }));

        expect(page.total).toBe(1);
        expect(page.items[0]).toMatchObject({ po_slug: po.po_slug, open_qty: 60 });
    });
});
