import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
    fetchItemOpenPoQuantityMap,
    fetchOpenPoQuantityMap,
} from "../../../modules/application/forecast/rm/internal/rm-open-po.shared.js";
import { QueryForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { getForecastRm } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { cleanupItemQcPos, seedItemOrderedPo, seedItemReceipt } from "../../purchase/po/po-item-qc.fixture.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// S4-1 plan T14: purchase/qc po-qc-items BR17 (Open PO of an item = Σ open line quantity in the item unit, BR8) with AC18.
// The lines are inserted directly: the draft service is covered by T9. `item_unit_ratio_n/d` is the frozen line factor.
beforeEach(cleanupItemQcPos);
afterEach(cleanupItemQcPos);

/** Sets the line unit factor of one line: 1 line unit = n/d item units. */
const setRatio = async (poItemId: string, n: number, d = 1): Promise<void> => {
    await prisma.purchaseOrderItem.update({ where: { id: poItemId }, data: { item_unit_ratio_n: n, item_unit_ratio_d: d } });
};

describe("BR17: Open PO of an item in the item unit", () => {
    test("AC18: an ORDERED line of 3 ROLL (1 ROLL = 500 PCS) with 1 ROLL received gives Open PO 1,000", async () => {
        const po = await seedItemOrderedPo([3]);
        await setRatio(po.po_item_ids[0]!, 500);
        await seedItemReceipt(po, { qty: 1 });

        const open = await fetchItemOpenPoQuantityMap(prisma, po.item_ids);

        expect(open.get(po.item_ids[0]!)).toBe(1000);
    });

    test("BR17: a PARTIALLY_RECEIVED PO counts; the cancelled quantity of the line does not", async () => {
        const po = await seedItemOrderedPo([10]);
        await setRatio(po.po_item_ids[0]!, 500);
        await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { cancelled_qty: 2 } });
        await seedItemReceipt(po, { qty: 3 });

        const open = await fetchItemOpenPoQuantityMap(prisma, po.item_ids);

        expect(open.get(po.item_ids[0]!)).toBe((10 - 2 - 3) * 500);
    });

    test("BR17: a DRAFT PO and a RECEIVED PO add nothing", async () => {
        const draft = await seedItemOrderedPo([4]);
        const received = await seedItemOrderedPo([4]);
        await prisma.purchaseOrder.update({ where: { id: draft.po_id }, data: { status: "DRAFT" } });
        await prisma.purchaseOrder.update({ where: { id: received.po_id }, data: { status: "RECEIVED" } });

        const open = await fetchItemOpenPoQuantityMap(prisma, [...draft.item_ids, ...received.item_ids]);

        expect(open.get(draft.item_ids[0]!) ?? 0).toBe(0);
        expect(open.get(received.item_ids[0]!) ?? 0).toBe(0);
    });

    test("BR8: a fractional factor stays exact (1 PACK = 100/3 KG, 3 PACK open = 100 KG)", async () => {
        const po = await seedItemOrderedPo([3]);
        await setRatio(po.po_item_ids[0]!, 100, 3);

        const open = await fetchItemOpenPoQuantityMap(prisma, po.item_ids);

        expect(open.get(po.item_ids[0]!)).toBe(100);
    });

    test("BR17: two lines of one item in different units add up in the item unit", async () => {
        const first = await seedItemOrderedPo([3]);
        await setRatio(first.po_item_ids[0]!, 500);
        const second = await seedItemOrderedPo([200]);
        // Move the second line to the item of the first PO: one item, one unit (ratio 1), another PO.
        await prisma.purchaseOrderItem.update({ where: { id: second.po_item_ids[0]! }, data: { item_id: first.item_ids[0]! } });

        const open = await fetchItemOpenPoQuantityMap(prisma, first.item_ids);

        expect(open.get(first.item_ids[0]!)).toBe(1500 + 200);
    });

    test("an empty id list reads nothing", async () => {
        expect((await fetchItemOpenPoQuantityMap(prisma, [])).size).toBe(0);
    });
});

describe("the RM variant stays for old rows (N4)", () => {
    test("the RM Open PO reads no item line, and the item Open PO reads no RM line", async () => {
        const po = await seedItemOrderedPo([3]);
        await setRatio(po.po_item_ids[0]!, 500);

        const rmOpen = await fetchOpenPoQuantityMap(prisma, po.item_ids);
        const itemOpen = await fetchItemOpenPoQuantityMap(prisma, po.item_ids);

        expect(rmOpen.size).toBe(0);
        expect(itemOpen.get(po.item_ids[0]!)).toBe(1500);
    });
});

describe("AC18: RM Recommendation shows the Open PO of an item in the item unit (BR17)", () => {
    const planning = itemPlanningFixture("OPOR-");
    const cleanupRead = async (): Promise<void> => {
        await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier: { code: "OPORS1" } } } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier: { code: "OPORS1" } } });
        await prisma.supplier.deleteMany({ where: { code: "OPORS1" } });
        await planning.cleanup();
    };
    beforeEach(async () => {
        await cleanupRead();
        await planning.pinSetting();
    });
    afterEach(async () => {
        await cleanupRead();
        await planning.restoreSetting();
    });

    test("an ORDERED line of 2 ROLL (1 ROLL = 500 PCS) shows Open PO 1,000 on the item row", async () => {
        const conversion = await planning.createConversion("SHR", "PCS", [["PCS", 500, "ROLL", 1]]);
        const shr = await planning.createRm({ sku: "OPOR-SHR-10", unit: "PCS", conversionId: conversion.conversionId });
        const fg = await planning.createFg({ sku: "OPOR-A" });
        await planning.setRecipe(fg.id, [{ componentId: shr.id, quantity: 1 }]);
        await planning.setForecast(fg.id, 1, 2027, { base: 10 });
        const supplier = await prisma.supplier.create({ data: { code: "OPORS1", name: "OPOR S1", slug: "opors1", source: "LOCAL" } });
        const po = await prisma.purchaseOrder.create({
            data: {
                slug: "opor-po-1", po_number: "PO-OPOR-1", supplier_id: supplier.id, source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: 1,
                po_date: new Date("2027-01-02T00:00:00.000Z"), total_amount: 200_000, total_amount_idr: 200_000, supplier_payable_amount: 200_000,
                supplier_payable_amount_idr: 200_000, created_by: "opor@test.local", updated_by: "opor@test.local",
            },
        });
        await prisma.purchaseOrderItem.create({
            data: {
                slug: "opor-po-1-item", po_id: po.id, item_id: shr.id, item_type: "RM", unit_id: conversion.units.ROLL!, item_unit_ratio_n: 500, item_unit_ratio_d: 1,
                rm_code_snapshot: shr.sku, rm_name_snapshot: "OPOR SHR-10", ordered_qty: 2, manual_qty: 2, unit_price: 100_000,
            },
        });
        const query = QueryForecastRmSchema.parse({ start_month: "1", start_year: "2027", horizon: "1", take: "500" });

        const row = (await getForecastRm(prisma, query)).items.find((item) => item.sku === "OPOR-SHR-10");

        expect(row?.open_po_quantity).toBe(1000);
    });
});
