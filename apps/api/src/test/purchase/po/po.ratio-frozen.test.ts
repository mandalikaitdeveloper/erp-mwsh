import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { createDraft } from "../../../modules/application/purchase/po/po.service.js";
import { fetchItemOpenPoQuantityMap } from "../../../modules/application/forecast/rm/internal/rm-open-po.shared.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";
import { PO_ITEM_ACTOR, poItemFixture } from "./po-item.fixture.js";
import type { RequestUser } from "../../../types/index.js";

// S4-1 plan T14: po-qc-items BR8 (the line factor is frozen on the line) with AC28, read through the Open PO of
// BR17 (Σ open line quantity × factor, in the item unit). Clock: 2027-01-11.
const PREFIX = "PORF-";
const NOW = new Date("2027-01-11T12:00:00.000Z");
const fixture = poItemFixture(PREFIX);
const system: RequestUser = { id: "po-ratio-system", role: "staff", perms: [], email: PO_ITEM_ACTOR, is_system: true };

let supplier = { id: 0, slug: "" };
let shr = { id: "", pcs: 0, roll: 0, conversionId: 0 };

const line = (qty: number) => ({ item_id: shr.id, unit_id: shr.roll, ordered_qty: qty, manual_qty: qty, unit_price: 100_000, allocations: [] });
const draftOn = (poDate: string, qty: number) =>
    createDraft(
        { supplier_slug: supplier.slug, po_date: new Date(poDate), items: [line(qty)], idempotency_key: crypto.randomUUID() } as unknown as Parameters<typeof createDraft>[0],
        system,
        undefined,
        PO_ITEM_ACTOR,
    );
const order = (slug: string) =>
    prisma.purchaseOrder.update({ where: { slug }, data: { status: "ORDERED", po_number: `${PREFIX}${slug.slice(-6)}`.toUpperCase() } });
const openOf = async (): Promise<number> => (await fetchItemOpenPoQuantityMap(prisma, [shr.id])).get(shr.id) ?? 0;

beforeAll(() => setSystemTime(NOW));
afterAll(() => setSystemTime());
beforeEach(async () => {
    setSystemTime(NOW);
    await cleanupUnitFixtures();
    await fixture.cleanup();
    supplier = await fixture.createSupplier("S");
    // SHR-10: item unit PCS, 1 ROLL = 500 PCS.
    const conversion = await fixture.createConversion("SHR", "PCS", [["PCS", 500, "ROLL", 1]]);
    const item = await fixture.createRm({ sku: `${PREFIX}SHR-10`, unit: "PCS", conversionId: conversion.conversionId });
    shr = { id: item.id, pcs: conversion.units.PCS!, roll: conversion.units.ROLL!, conversionId: conversion.conversionId };
    await fixture.linkSupplier(shr.id, supplier.id, 100_000);
});
afterEach(async () => {
    await cleanupUnitFixtures();
    await fixture.cleanup();
});

describe("BR8: the frozen line factor in Open PO", () => {
    test("AC28: after the conversion becomes 1 ROLL = 400 PCS, the saved 3 ROLL line still means 1,500 PCS", async () => {
        const created = await draftOn("2027-01-15", 3);
        await order(created.slug);
        expect(await openOf()).toBe(1500);

        await prisma.unitConversionLevel.updateMany({ where: { conversion_id: shr.conversionId }, data: { parent_quantity: 400 } });

        expect(await openOf()).toBe(1500);
        const [stored] = await prisma.purchaseOrderItem.findMany({ where: { po: { slug: created.slug } } });
        expect(`${stored!.item_unit_ratio_n}/${stored!.item_unit_ratio_d}`).toBe("500/1");
    });

    test("AC28: a new ROLL line after the change means 400 PCS each, beside the old line", async () => {
        const first = await draftOn("2027-01-15", 3);
        await order(first.slug);
        await prisma.unitConversionLevel.updateMany({ where: { conversion_id: shr.conversionId }, data: { parent_quantity: 400 } });

        // Manual lines (no Work Order) do not hold the item for the month (BR11), so the same month works.
        const second = await draftOn("2027-01-20", 2);
        await order(second.slug);

        const [fresh] = await prisma.purchaseOrderItem.findMany({ where: { po: { slug: second.slug } } });
        expect(`${fresh!.item_unit_ratio_n}/${fresh!.item_unit_ratio_d}`).toBe("400/1");
        expect(await openOf()).toBe(3 * 500 + 2 * 400);
    });
});
