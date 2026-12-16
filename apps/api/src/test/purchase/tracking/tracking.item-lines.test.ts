import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import {
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingProductionItemListSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import {
    ALL_CATEGORY_READ,
    TRACKING_READER,
    TRACKING_WRITER,
    cleanupTracking,
    day,
    seedTrackingPo,
    seedProduction,
    seedShipment,
    seedItemTrackingPo,
} from "./tracking.fixture.js";
import { cleanupShipping, finishProduction } from "./tracking.shipping.fixture.js";

// S4-1 T13: PO Tracking and the Delivery lists on item lines. BR3 (old rows hidden), BR18 and AC19 (item fields on the
// tracking item, the shipment item, and the production row; no RM field), BR26 and AC32 (Delivery production row).
// The shipment save of an item PO (BR22 in S4-1, BR27 and AC33 since S4-2) is tested in `tracking.item-arrival.test.ts`.
// bun test --serial src/test/purchase/tracking/tracking.item-lines.test.ts
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;
const NOW = new Date("2027-03-10T05:00:00.000Z");
const RM_FIELDS = ["rm", "rm_code", "rm_name", "rm_slug", "paired_fg", "uom"] as const;

const tokens = { reader: "" };
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", is_system: false, email: "staff@test.local", perms });
beforeAll(async () => {
    tokens.reader = await token([P.trackingRead, ...ALL_CATEGORY_READ]);
});
beforeEach(cleanupTracking);
afterEach(cleanupTracking);
afterEach(cleanupShipping);

const get = (path: string, bearer = tokens.reader) => app.request(`${BASE}${path}`, { headers: { Authorization: `Bearer ${bearer}` } });
const data = async <T>(response: Response): Promise<T> => (await response.json() as { data: T }).data;
const expectNoRmField = (row: object) => { for (const field of RM_FIELDS) expect(row).not.toHaveProperty(field); };
/** 3 ROLL of an item whose unit is PCS, 1 ROLL = 500 PCS (AC32). */
const ROLL_LINE = { unit: "ROLL", ratio: 500, item_unit: "PCS" };

describe("detail items carry the item fields and no RM field (BR18, AC19, N8)", () => {
    test("an item line shows the item, the line unit, the frozen ratio, the item unit, and the quantity in the item unit", async () => {
        const po = await seedItemTrackingPo({ quantities: [3], lines: [ROLL_LINE] });
        const sku = (await prisma.item.findUniqueOrThrow({ where: { id: po.item_ids[0]! } })).sku;

        const detail = await trackingService.detail(po.po_slug, TRACKING_READER, NOW);

        const [line] = detail.items;
        expect(line).toMatchObject({
            slug: po.po_item_slugs[0],
            unit: "ROLL",
            net_ordered_qty: 3,
            item: { id: po.item_ids[0], sku, type: "RM" },
            item_unit_ratio: { n: "500", d: "1" },
            item_unit: { name: "PCS" },
            item_unit_qty: 1500,
        });
        expect(line!.unit_id).toBeGreaterThan(0);
        expectNoRmField(line!);
        expect(ResponsePurchaseTrackingDetailSchema.parse(JSON.parse(JSON.stringify(detail)))).toBeDefined();
    });

    test("the route sends the same fields", async () => {
        const po = await seedItemTrackingPo({ quantities: [3], lines: [ROLL_LINE] });

        const response = await get(`/${po.po_slug}`);

        expect(response.status).toBe(200);
        const { items } = await data<{ items: Array<Record<string, unknown>> }>(response);
        expect(items[0]).toMatchObject({ unit: "ROLL", item_unit_qty: 1500 });
        expectNoRmField(items[0]!);
    });

    test("a shipment item shows the item fields in the line unit and no RM field", async () => {
        const po = await seedItemTrackingPo({ quantities: [10], lines: [{ unit: "ROLL", ratio: 500, item_unit: "PCS" }] });
        const shipment = await seedShipment(po, { shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 2 }] });

        const found = await trackingService.getShipment(po.po_slug, shipment.slug, TRACKING_READER, NOW);

        const [line] = found.items;
        expect(line).toMatchObject({ po_item_slug: po.po_item_slugs[0], unit: "ROLL", quantity: 2, item_unit_qty: 1000, item: { id: po.item_ids[0] } });
        expectNoRmField(line!);
        expect(ResponsePurchaseTrackingShipmentSchema.parse(JSON.parse(JSON.stringify(found)))).toBeDefined();
        const listed = await trackingService.listShipments(po.po_slug, { page: 1, take: 25 }, TRACKING_READER, NOW);
        expectNoRmField(listed.items[0]!.items[0]!);
    });
});

describe("shippable quantity of an item line (BR32)", () => {
    test("the detail shows the arrival room minus the shipments that have not arrived, never below 0, in the line unit", async () => {
        const po = await seedItemTrackingPo({ quantities: [100], lines: [{ unit: "ROLL", ratio: 500, item_unit: "PCS" }] });
        // PB-BR3: the detail holds back the quantity whose production is not finished; this case tests the BR31 room.
        await finishProduction(po.po_slug);
        const shippable = async () => (await trackingService.detail(po.po_slug, TRACKING_WRITER, NOW)).items[0]?.shippable_qty;
        expect(await shippable()).toBe(100);

        await seedShipment(po, { items: [{ index: 0, qty: 30 }] });
        expect(await shippable()).toBe(70);

        await seedShipment(po, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 200 }] });
        expect(await shippable()).toBe(0);
    });
});

describe("old-row POs never show (BR3, N9)", () => {
    test("the list, the detail, the Delivery lists, and the change journal do not show a PO of rm_id lines", async () => {
        const item = await seedItemTrackingPo({ quantities: [5] });
        const old = await seedTrackingPo({ quantities: [5] });
        await seedProduction(old, 0, { stage: "IN_PRODUCTION", planned_start_date: day("2027-03-01") });
        await seedShipment(old, { shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 1 }] });

        const list = await trackingService.list({ tab: "active", page: 1, take: 50 }, TRACKING_READER, NOW);
        expect(list.items.map((row) => row.slug)).toEqual([item.po_slug]);
        expect(list.total).toBe(1);
        await expect(trackingService.detail(old.po_slug, TRACKING_READER, NOW)).rejects.toMatchObject({ statusCode: 404 });
        expect((await get(`/${old.po_slug}`)).status).toBe(404);
        const production = await trackingService.listProductionItems({ page: 1, take: 50 }, TRACKING_READER, NOW);
        expect(production.items.map((row) => row.po.slug)).toEqual([item.po_slug]);
        expect(production.summary).toMatchObject({ po_count: 1, item_count: 1 });
        const deliveries = await trackingService.listDeliveries({ tab: "all", page: 1, take: 50 }, TRACKING_READER, NOW);
        expect(deliveries.items.every((row) => row.po.slug !== old.po_slug)).toBe(true);
    });

    test("a production save and a remark save on an old-row PO answer 404 and write nothing", async () => {
        const old = await seedTrackingPo({ quantities: [5] });

        await expect(trackingService.setProduction(old.po_slug, old.po_item_slugs[0]!, {
            idempotency_key: crypto.randomUUID(), expected_revision: 0, stage: "IN_PRODUCTION",
        }, TRACKING_WRITER, NOW)).rejects.toMatchObject({ statusCode: 404 });
        await expect(trackingService.setRemark(old.po_slug, {
            idempotency_key: crypto.randomUUID(), expected_version: 0, remark: "x",
        }, TRACKING_WRITER)).rejects.toMatchObject({ statusCode: 404 });

        expect(await prisma.purchaseTrackingProduction.count({ where: { po_id: old.po_id } })).toBe(0);
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: old.po_id } })).toBe(0);
        expect(await prisma.purchaseTrackingPoRemark.count({ where: { po_id: old.po_id } })).toBe(0);
    });

    test("a shipment read and a journal read on an old-row PO answer 404 (BR3, N14)", async () => {
        const old = await seedTrackingPo({ quantities: [5] });
        const shipment = await seedShipment(old, { shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 1 }] });

        await expect(trackingService.listShipments(old.po_slug, { page: 1, take: 25 }, TRACKING_READER, NOW)).rejects.toMatchObject({ statusCode: 404 });
        await expect(trackingService.getShipment(old.po_slug, shipment.slug, TRACKING_READER, NOW)).rejects.toMatchObject({ statusCode: 404 });
        await expect(trackingService.listChanges(old.po_slug, { page: 1, take: 25 }, TRACKING_READER)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("a production save on an item PO still works (BR22 keeps production tracking)", async () => {
        const po = await seedItemTrackingPo({ quantities: [5] });

        const { production } = await trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, {
            idempotency_key: crypto.randomUUID(), expected_revision: 0, stage: "IN_PRODUCTION", production_days: 10,
        }, TRACKING_WRITER, NOW);

        expect(production).toMatchObject({ po_item_slug: po.po_item_slugs[0], stage: "IN_PRODUCTION", production_days: 10, revision: 1 });
    });
});

describe("Delivery production row of an item line (BR26, AC32)", () => {
    test("AC32: the row shows the SKU, the item name, 3 ROLL, and = 1500 PCS; a search by SKU finds it; an old-row PO does not show", async () => {
        const po = await seedItemTrackingPo({ quantities: [3], lines: [ROLL_LINE] });
        const old = await seedTrackingPo({ quantities: [3] });
        const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.po_item_ids[0]! } });
        const item = await prisma.item.findUniqueOrThrow({ where: { id: po.item_ids[0]! } });

        const response = await get(`/production-items?search=${encodeURIComponent(item.sku)}`);

        expect(response.status).toBe(200);
        const body = ResponsePurchaseTrackingProductionItemListSchema.parse(await data(response));
        expect(body.items).toHaveLength(1);
        const [row] = body.items;
        expect(row).toMatchObject({
            po_item_slug: line.slug,
            unit: "ROLL",
            net_ordered_qty: 3,
            shipped_qty: 0,
            outstanding_qty: -3,
            item: { id: item.id, sku: item.sku, name: line.rm_name_snapshot, type: "RM" },
            item_unit_ratio: { n: "500", d: "1" },
            item_unit: { name: "PCS" },
            item_unit_qty: 1500,
        });
        expectNoRmField(row!);
        expect(body.items.some((entry) => entry.po.slug === old.po_slug)).toBe(false);
        expect(body.summary.outstanding_by_unit).toEqual([{ unit: "ROLL", qty: "3" }]);
    });

    test("the search also matches the item name, and a PO number still matches", async () => {
        const po = await seedItemTrackingPo({ quantities: [3] });
        const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.po_item_ids[0]! } });

        const byName = await trackingService.listProductionItems({ page: 1, take: 50, search: line.rm_name_snapshot.toUpperCase() }, TRACKING_READER, NOW);
        const byNumber = await trackingService.listProductionItems({ page: 1, take: 50, search: po.po_number.toLowerCase() }, TRACKING_READER, NOW);
        const none = await trackingService.listProductionItems({ page: 1, take: 50, search: "no-such-sku-zz" }, TRACKING_READER, NOW);

        expect(byName.items.map((row) => row.po.slug)).toEqual([po.po_slug]);
        expect(byNumber.items.map((row) => row.po.slug)).toEqual([po.po_slug]);
        expect(none.items).toHaveLength(0);
    });

    test("a row in the unit of its line keeps the quantities in the line unit when the production row exists", async () => {
        const po = await seedItemTrackingPo({ quantities: [4], lines: [ROLL_LINE] });
        await seedProduction(po, 0, { stage: "IN_PRODUCTION", planned_start_date: day("2027-03-01"), actual_start_date: day("2027-03-01"), planned_finish_date: day("2027-03-21"), production_days: 20 });

        const { items } = await trackingService.listProductionItems({ page: 1, take: 50 }, TRACKING_READER, NOW);

        expect(items[0]).toMatchObject({ unit: "ROLL", net_ordered_qty: 4, item_unit_qty: 2000, production: { stage: "IN_PRODUCTION", production_days: 20 } });
    });
});

// L234: the four cases of "a shipment save on an item PO is refused until S4-2 (BR22, AC23)" retire with BR22 (S4-2 removes the
// 409 `QC_ITEM_FLOW_PENDING`). AC33 in `tracking.item-arrival.test.ts` replaces them: the same save now passes and creates the
// incoming at Q. The legacy old-row save case retires with BR28 (AC34 there: the old-row save answers 404).
