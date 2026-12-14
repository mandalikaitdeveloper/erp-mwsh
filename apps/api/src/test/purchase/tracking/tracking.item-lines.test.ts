import { afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import {
    PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD,
    PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD,
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingProductionItemListSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as s3Lib from "../../../lib/s3.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { fakeS3Storage, pdfFile } from "../../qc/incoming/incoming.fixture.js";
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
import { SHIPPER, cleanupShipping, destinationFor, finishProduction } from "./tracking.shipping.fixture.js";

// S4-1 T13: PO Tracking and the Delivery lists on item lines. BR3 (old rows hidden), BR18 and AC19 (item fields on the
// tracking item, the shipment item, and the production row; no RM field), BR26 and AC32 (Delivery production row),
// BR22 and AC23 (a shipment save with a document or a destination on an item PO is refused with 409 until S4-2).
// bun test --serial src/test/purchase/tracking/tracking.item-lines.test.ts
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;
const NOW = new Date("2027-03-10T05:00:00.000Z");
const RM_FIELDS = ["rm", "rm_code", "rm_name", "rm_slug", "paired_fg", "uom"] as const;

fakeS3Storage();
const putSpy = spyOn(s3Lib, "putObject");
const deleteSpy = spyOn(s3Lib, "deleteObject");

const tokens = { reader: "", shipper: "" };
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", is_system: false, email: "staff@test.local", perms });
beforeAll(async () => {
    tokens.reader = await token([P.trackingRead, ...ALL_CATEGORY_READ]);
    tokens.shipper = await token(SHIPPER.perms);
});
beforeEach(async () => {
    await cleanupTracking();
    putSpy.mockReset();
    putSpy.mockImplementation(async () => {});
    deleteSpy.mockReset();
    deleteSpy.mockImplementation(async () => {});
});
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

describe("a shipment save on an item PO is refused until S4-2 (BR22, AC23)", () => {
    const multipart = (payload: Record<string, unknown>, withFile: boolean): FormData => {
        const form = new FormData();
        form.set(PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD, JSON.stringify(payload));
        if (withFile) form.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, pdfFile("sj.pdf", "ac23"));
        return form;
    };
    // A STANDARD destination warehouse and the QC_INCOMING warehouse of the shipping fixture; `cleanupShipping` removes them.
    const destination = (): Promise<string> => destinationFor(crypto.randomUUID());

    test("AC23: a new shipment with a Surat Jalan file and a destination answers 409 QC_ITEM_FLOW_PENDING and stores nothing", async () => {
        const po = await seedItemTrackingPo({ quantities: [10] });
        await finishProduction(po.po_slug);
        const payload = {
            idempotency_key: crypto.randomUUID(), transport_method: "SEA", destination_warehouse_slug: await destination(),
            items: [{ po_item_slug: po.po_item_slugs[0], quantity: 4 }],
        };

        const response = await app.request(`${BASE}/${po.po_slug}/shipments`, { method: "POST", headers: { Authorization: `Bearer ${tokens.shipper}` }, body: multipart(payload, true) });

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({
            success: false, code: "QC_ITEM_FLOW_PENDING", message: "Pengiriman PO item belum bisa disimpan sampai alur QC item tersedia (S4-2).",
        });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(await prisma.qCIncoming.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("AC23: an update save of an existing shipment with a new document gets the same 409 and changes nothing", async () => {
        const po = await seedItemTrackingPo({ quantities: [10] });
        const shipment = await seedShipment(po, { shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 4 }] });
        const payload = { idempotency_key: crypto.randomUUID(), expected_revision: 1, destination_warehouse_slug: await destination(), sj_number: "SJ-1" };

        const response = await app.request(`${BASE}/${po.po_slug}/shipments/${shipment.slug}`, { method: "PATCH", headers: { Authorization: `Bearer ${tokens.shipper}` }, body: multipart(payload, true) });

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "QC_ITEM_FLOW_PENDING" });
        expect(putSpy).not.toHaveBeenCalled();
        const stored = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } });
        expect(stored.revision).toBe(1);
        expect(await prisma.qCIncoming.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("the 409 comes before the document checks: a destination without a file, and SJ data alone, are 409 too", async () => {
        const po = await seedItemTrackingPo({ quantities: [10] });
        await finishProduction(po.po_slug);
        const create = (extra: Record<string, unknown>) => trackingService.createShipment(po.po_slug, {
            idempotency_key: crypto.randomUUID(), transport_method: "SEA", items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 4 }], ...extra,
        }, SHIPPER, NOW);

        await expect(create({ destination_warehouse_slug: await destination() })).rejects.toMatchObject({ statusCode: 409, code: "QC_ITEM_FLOW_PENDING" });
        await expect(create({ sj_number: "SJ-9" })).rejects.toMatchObject({ statusCode: 409, code: "QC_ITEM_FLOW_PENDING" });
        await expect(trackingService.createShipment(po.po_slug, {
            idempotency_key: crypto.randomUUID(), transport_method: "SEA", items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 4 }],
            destination_warehouse_slug: await destination(),
        }, SHIPPER, NOW, { sj_files: [pdfFile("sj.pdf", "x")] })).rejects.toMatchObject({ code: "QC_ITEM_FLOW_PENDING" });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("a shipment save of an old-row PO keeps its legacy path (the old QC flow enters through it until S12)", async () => {
        const old = await seedTrackingPo({ quantities: [10] });
        await finishProduction(old.po_slug);
        const slug = await destination();

        const outcome = await trackingService.createShipment(old.po_slug, {
            idempotency_key: crypto.randomUUID(), transport_method: "SEA", destination_warehouse_slug: slug,
            items: [{ po_item_slug: old.po_item_slugs[0]!, quantity: 4 }],
        }, SHIPPER, NOW, { sj_files: [pdfFile("sj.pdf", "legacy")] });

        expect(outcome.shipment.items[0]).toMatchObject({ rm_code: expect.any(String), quantity: 4 });
        expect(await prisma.qCIncoming.count({ where: { po_id: old.po_id } })).toBe(1);
    });
});
