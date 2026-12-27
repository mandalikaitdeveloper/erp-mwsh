import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD, PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD } from "@erp/shared/purchase/tracking/tracking.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as s3Lib from "../../../lib/s3.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { demoteQcWarehouse, ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { fakeS3Storage, pdfFile } from "../../qc/incoming/incoming.fixture.js";
import {
    addFgLine,
    cleanupQcItemFixture,
    clearMainWarehouse,
    seedMainWarehouses,
    shipItemPo,
    type MainWarehouses,
} from "../../qc/qc-item.fixture.js";
import { cleanupTracking, day, seedItemTrackingPo, seedShipment, seedTrackingPo } from "./tracking.fixture.js";
import { SHIPPER, cleanupShipping, finishProduction } from "./tracking.shipping.fixture.js";

// S4-2b T8: the shipment save of an ITEM PO creates the QC incoming at the QC Warehouse Q (BR27, BR35), names the main Warehouse
// of each type (BR13, BR34), and refuses an old-row PO (BR28). Every case goes through the route (L558).
// AC33 (the save passes, BR22 is gone), AC12 (destinations), AC45 (no main holder), AC34 (old-row PO), Q missing or trashed,
// the edit state through the item relation (N9), and the held-lock race of the save against a main mark move (L381).
// bun test --serial src/test/purchase/tracking/tracking.item-arrival.test.ts
const BASE = "/api/app/purchase/tracking";
const ROLL_LINE = { unit: "ROLL", ratio: 500, item_unit: "PCS" };

fakeS3Storage();
const putSpy = spyOn(s3Lib, "putObject");
const deleteSpy = spyOn(s3Lib, "deleteObject");
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

let shipperToken = "";
let warehouses: MainWarehouses;
beforeAll(async () => {
    shipperToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", is_system: false, email: "staff@test.local", perms: SHIPPER.perms });
});
beforeEach(async () => {
    await cleanupTracking();
    putSpy.mockReset();
    putSpy.mockImplementation(async () => {});
    deleteSpy.mockReset();
    deleteSpy.mockImplementation(async () => {});
    warehouses = await seedMainWarehouses();
});
afterEach(async () => {
    await cleanupTracking();
    await cleanupShipping();
    await cleanupQcItemFixture();
    await ensureQcWarehouse();
});

const multipart = (payload: Record<string, unknown>, withFile: boolean): FormData => {
    const form = new FormData();
    form.set(PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD, JSON.stringify(payload));
    // PU4 BR10 (plan N5): every shipment save carries a Packing List file.
    if (withFile) form.append(PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD, pdfFile("pl.pdf", String(payload.idempotency_key)));
    return form;
};
const send = async (method: "POST" | "PATCH", path: string, payload: Record<string, unknown>, withFile = true): Promise<Response> =>
    app.request(`${BASE}${path}`, { method, headers: { Authorization: `Bearer ${shipperToken}` }, body: multipart(payload, withFile) });
const create = (poSlug: string, body: { destination_warehouse_slug?: string; items: Array<Record<string, unknown>> } & Record<string, unknown>) =>
    send("POST", `/${poSlug}/shipments`, { idempotency_key: crypto.randomUUID(), transport_method: "SEA", ...body });

type Body = { success: boolean; code?: string; message?: string; data?: Record<string, unknown>; details?: Array<{ path: Array<string | number>; message: string }> };
const body = async (response: Response): Promise<Body> => (await response.json()) as Body;

/** Nothing of a refused save is stored: no shipment, no incoming, no journal row, no object (BR34, AC12, AC34). */
const expectNothingStored = async (poId: string) => {
    expect(putSpy).not.toHaveBeenCalled();
    expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: poId } })).toBe(0);
    expect(await prisma.qCIncoming.count({ where: { po_id: poId } })).toBe(0);
    expect(await prisma.purchaseTrackingChange.count({ where: { po_id: poId } })).toBe(0);
};

describe("AC33: the save of an item PO creates the incoming at Q (BR27)", () => {
    test("a new shipment with a Packing List file: QC incoming AWAITING_RECEIPT at Q holds SHR-10 3 ROLL for W1, no QC_ITEM_FLOW_PENDING", async () => {
        const po = await seedItemTrackingPo({ quantities: [3], lines: [ROLL_LINE] });
        await finishProduction(po.po_slug);

        const response = await create(po.po_slug, { destination_warehouse_slug: warehouses.w1.slug, items: [{ po_item_slug: po.po_item_slugs[0], quantity: 3 }] });

        const saved = await body(response);
        expect(response.status).toBe(201);
        expect(saved.code).not.toBe("QC_ITEM_FLOW_PENDING");
        expect(saved.data).toMatchObject({ incoming_created: true, qc_incoming: { status: "AWAITING_RECEIPT" }, destination: { slug: warehouses.w1.slug } });
        const incoming = await prisma.qCIncoming.findFirstOrThrow({
            where: { po_id: po.po_id },
            include: { items: true, attachments: { where: { deleted_at: null } } },
        });
        expect(incoming).toMatchObject({ status: "AWAITING_RECEIPT", qc_warehouse_id: warehouses.qc.id });
        expect(incoming.attachments).toHaveLength(1);
        expect(incoming.items).toHaveLength(1);
        expect(incoming.items[0]).toMatchObject({
            item_id: po.item_ids[0], item_type: "RM", rm_id: null, po_item_id: po.po_item_ids[0], uom_snapshot: "ROLL",
            destination_warehouse_id: warehouses.w1.id, destination_kind: "RM",
        });
        expect(incoming.items[0]!.delivery_note_qty.toNumber()).toBe(3);
        expect(putSpy).toHaveBeenCalledTimes(1);
    });
});

describe("AC12: the destinations are the main Warehouses (BR13)", () => {
    const twoLines = async () => {
        const po = await seedItemTrackingPo({ quantities: [3], lines: [ROLL_LINE] });
        const fg = await addFgLine(po, 100);
        await finishProduction(po.po_slug);
        return { po, rm: po.po_item_slugs[0]!, fg: fg.po_item_slug };
    };

    test("KTP-GOR to F1 passes; the incoming holds SHR-10 for W1 and KTP-GOR for F1 (FG kind)", async () => {
        const { po, rm, fg } = await twoLines();

        const response = await create(po.po_slug, {
            destination_warehouse_slug: warehouses.w1.slug,
            items: [{ po_item_slug: rm, quantity: 3 }, { po_item_slug: fg, quantity: 100, destination_warehouse_slug: warehouses.f1.slug }],
        });

        expect(response.status).toBe(201);
        const incoming = await prisma.qCIncoming.findFirstOrThrow({ where: { po_id: po.po_id }, include: { items: { include: { po_item: { select: { slug: true } } } } } });
        const bySlug = new Map(incoming.items.map((row) => [row.po_item?.slug, row]));
        expect(bySlug.get(rm)).toMatchObject({ item_type: "RM", destination_warehouse_id: warehouses.w1.id, destination_kind: "RM" });
        expect(bySlug.get(fg)).toMatchObject({ item_type: "FG", destination_warehouse_id: warehouses.f1.id, destination_kind: "FG" });
        const saved = (await body(response)).data as { items: Array<{ po_item_slug: string; destination: { slug: string; kind: string } | null }> };
        expect(saved.items.find((row) => row.po_item_slug === fg)?.destination).toMatchObject({ slug: warehouses.f1.slug, kind: "FG" });
        expect(saved.items.find((row) => row.po_item_slug === rm)?.destination).toBeNull();
    });

    test("SHR-10 to F1 is 422 QC_DESTINATION_NOT_ALLOWED at its item field; nothing is stored", async () => {
        const { po, rm, fg } = await twoLines();

        const response = await create(po.po_slug, {
            destination_warehouse_slug: warehouses.w1.slug,
            items: [{ po_item_slug: fg, quantity: 100 }, { po_item_slug: rm, quantity: 3, destination_warehouse_slug: warehouses.f1.slug }],
        });

        const refused = await body(response);
        expect(response.status).toBe(422);
        expect(refused.code).toBe("QC_DESTINATION_NOT_ALLOWED");
        expect(refused.details?.some((detail) => detail.path.join(".") === "items.1.destination_warehouse_slug")).toBe(true);
        await expectNothingStored(po.po_id);
    });

    test("KTP-GOR to F2 (not the main FG) is 422; nothing is stored", async () => {
        const { po, rm, fg } = await twoLines();

        const response = await create(po.po_slug, {
            destination_warehouse_slug: warehouses.w1.slug,
            items: [{ po_item_slug: rm, quantity: 3 }, { po_item_slug: fg, quantity: 100, destination_warehouse_slug: warehouses.f2.slug }],
        });

        expect(response.status).toBe(422);
        expect((await body(response)).code).toBe("QC_DESTINATION_NOT_ALLOWED");
        await expectNothingStored(po.po_id);
    });

    test.each([["W2", () => warehouses.w2.slug], ["Q", () => warehouses.qc.slug], ["F1 (the FG mark)", () => warehouses.f1.slug]])(
        "shipment destination %s is 422 at destination_warehouse_slug; nothing is stored", async (_name, destination) => {
            const { po, rm } = await twoLines();

            const response = await create(po.po_slug, { destination_warehouse_slug: destination(), items: [{ po_item_slug: rm, quantity: 3 }] });

            const refused = await body(response);
            expect(response.status).toBe(422);
            expect(refused.code).toBe("QC_DESTINATION_NOT_ALLOWED");
            expect(refused.details?.some((detail) => detail.path.join(".") === "destination_warehouse_slug")).toBe(true);
            await expectNothingStored(po.po_id);
        },
    );
});

describe("AC45: a save without a main Warehouse is refused (BR34)", () => {
    test("no main RM: 409 WAREHOUSE_MAIN_NOT_SET and no shipment, incoming, or stored file", async () => {
        const po = await seedItemTrackingPo({ quantities: [3] });
        await finishProduction(po.po_slug);
        await clearMainWarehouse("RAW_MATERIAL");

        const response = await create(po.po_slug, { destination_warehouse_slug: warehouses.w1.slug, items: [{ po_item_slug: po.po_item_slugs[0], quantity: 3 }] });

        const refused = await body(response);
        expect(response.status).toBe(409);
        expect(refused).toMatchObject({ success: false, code: "WAREHOUSE_MAIN_NOT_SET", message: "Gudang utama belum diatur" });
        await expectNothingStored(po.po_id);
    });

    test("main RM set and no main FG: the save of SHR-10 passes, the FG option of KTP-GOR answers the same 409", async () => {
        const po = await seedItemTrackingPo({ quantities: [3] });
        const fg = await addFgLine(po, 100);
        await finishProduction(po.po_slug);
        await clearMainWarehouse("FINISH_GOODS");

        const refused = await create(po.po_slug, {
            destination_warehouse_slug: warehouses.w1.slug,
            items: [{ po_item_slug: po.po_item_slugs[0], quantity: 3 }, { po_item_slug: fg.po_item_slug, quantity: 100, destination_warehouse_slug: warehouses.f1.slug }],
        });
        expect(refused.status).toBe(409);
        expect(await body(refused)).toMatchObject({ code: "WAREHOUSE_MAIN_NOT_SET", message: "Gudang utama belum diatur" });
        await expectNothingStored(po.po_id);

        const passed = await create(po.po_slug, { destination_warehouse_slug: warehouses.w1.slug, items: [{ po_item_slug: po.po_item_slugs[0], quantity: 3 }] });
        expect(passed.status).toBe(201);
    });
});

describe("AC34: the save of an old-row PO is closed (BR28)", () => {
    test("create answers 404; no shipment, incoming, or stored file exists", async () => {
        const old = await seedTrackingPo({ quantities: [10] });
        await finishProduction(old.po_slug);

        const response = await create(old.po_slug, { destination_warehouse_slug: warehouses.w1.slug, items: [{ po_item_slug: old.po_item_slugs[0], quantity: 4 }] });

        expect(response.status).toBe(404);
        await expectNothingStored(old.po_id);
    });

    test("update of an old-row shipment answers 404 and changes nothing", async () => {
        const old = await seedTrackingPo({ quantities: [10] });
        const shipment = await seedShipment(old, { shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 4 }] });

        const response = await send("PATCH", `/${old.po_slug}/shipments/${shipment.slug}`, {
            idempotency_key: crypto.randomUUID(), expected_revision: shipment.revision, destination_warehouse_slug: warehouses.w1.slug, delivery_note_number: "SJ-1",
        });

        expect(response.status).toBe(404);
        expect(putSpy).not.toHaveBeenCalled();
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).revision).toBe(shipment.revision);
        expect(await prisma.qCIncoming.count({ where: { po_id: old.po_id } })).toBe(0);
    });
});

describe("the QC Warehouse Q (data.md → One QC Warehouse, BR35)", () => {
    test("Q in Trash: 404 QC_DOCUMENT_NOT_FOUND and nothing is stored", async () => {
        const po = await seedItemTrackingPo({ quantities: [3] });
        await finishProduction(po.po_slug);
        await prisma.warehouse.update({ where: { id: warehouses.qc.id }, data: { deleted_at: new Date() } });

        const response = await create(po.po_slug, { destination_warehouse_slug: warehouses.w1.slug, items: [{ po_item_slug: po.po_item_slugs[0], quantity: 3 }] });

        expect(response.status).toBe(404);
        expect((await body(response)).code).toBe("QC_DOCUMENT_NOT_FOUND");
        await expectNothingStored(po.po_id);
    });

    test("no Warehouse with the QC role: 404 QC_DOCUMENT_NOT_FOUND and nothing is stored", async () => {
        const po = await seedItemTrackingPo({ quantities: [3] });
        await finishProduction(po.po_slug);
        await demoteQcWarehouse();

        const response = await create(po.po_slug, { destination_warehouse_slug: warehouses.w1.slug, items: [{ po_item_slug: po.po_item_slugs[0], quantity: 3 }] });

        expect(response.status).toBe(404);
        expect((await body(response)).code).toBe("QC_DOCUMENT_NOT_FOUND");
        await expectNothingStored(po.po_id);
    });

    test("Q holds RAW_MATERIAL only: an FG item line still gets its incoming at Q (BR36)", async () => {
        const po = await seedItemTrackingPo({ quantities: [3] });
        const fg = await addFgLine(po, 100);
        await finishProduction(po.po_slug);

        const response = await create(po.po_slug, { destination_warehouse_slug: warehouses.w1.slug, items: [{ po_item_slug: fg.po_item_slug, quantity: 100 }] });

        expect(response.status).toBe(201);
        const incoming = await prisma.qCIncoming.findFirstOrThrow({ where: { po_id: po.po_id }, include: { items: true } });
        expect(incoming.qc_warehouse_id).toBe(warehouses.qc.id);
        // An FG item without the FG option goes to the main RM Warehouse (BR13).
        expect(incoming.items[0]).toMatchObject({ item_id: fg.item_id, item_type: "FG", destination_kind: "RM", destination_warehouse_id: warehouses.w1.id });
    });
});

describe("the edit state reads the per-item destinations through the item relation (N9)", () => {
    test("an update that changes only the SJ number keeps the shipment destination and the FG option of the stored incoming", async () => {
        const po = await seedItemTrackingPo({ quantities: [3] });
        const fg = await addFgLine(po, 100);
        const { outcome, incoming } = await shipItemPo(po, {
            destination: warehouses.w1.slug,
            items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 3 }, { po_item_slug: fg.po_item_slug, quantity: 100, destination_warehouse_slug: warehouses.f1.slug }],
        });

        const response = await send("PATCH", `/${po.po_slug}/shipments/${outcome.shipment.slug}`, {
            idempotency_key: crypto.randomUUID(), expected_revision: outcome.shipment.revision, delivery_note_number: "SJ-EDIT-1",
        }, false);

        expect(response.status).toBe(200);
        const after = await prisma.qCIncoming.findUniqueOrThrow({ where: { id: incoming.id }, include: { items: { include: { po_item: { select: { slug: true } } } } } });
        expect(after.delivery_note_number).toBe("SJ-EDIT-1");
        const bySlug = new Map(after.items.map((row) => [row.po_item?.slug, row]));
        expect(bySlug.get(po.po_item_slugs[0]!)).toMatchObject({ destination_warehouse_id: warehouses.w1.id, destination_kind: "RM" });
        expect(bySlug.get(fg.po_item_slug)).toMatchObject({ destination_warehouse_id: warehouses.f1.id, destination_kind: "FG" });
    });

    test("the shipment read shows the destination and the per-item FG option from the item rows", async () => {
        const po = await seedItemTrackingPo({ quantities: [3] });
        const fg = await addFgLine(po, 100);
        const { outcome } = await shipItemPo(po, {
            destination: warehouses.w1.slug,
            items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 3 }, { po_item_slug: fg.po_item_slug, quantity: 100, destination_warehouse_slug: warehouses.f1.slug }],
        });

        const response = await app.request(`${BASE}/${po.po_slug}/shipments/${outcome.shipment.slug}`, { headers: { Authorization: `Bearer ${shipperToken}` } });

        expect(response.status).toBe(200);
        const read = (await body(response)).data as { destination: { slug: string }; items: Array<{ po_item_slug: string; destination: { slug: string; kind: string } | null }> };
        expect(read.destination.slug).toBe(warehouses.w1.slug);
        expect(read.items.find((row) => row.po_item_slug === fg.po_item_slug)?.destination).toMatchObject({ slug: warehouses.f1.slug, kind: "FG" });
    });
});

describe("held-lock race: a shipment save and a main mark move serialize (L381)", () => {
    test("the save waits on the main Warehouse (FOR SHARE against FOR UPDATE), then reads the moved mark and refuses W1", async () => {
        const po = await seedItemTrackingPo({ quantities: [3] });
        await finishProduction(po.po_slug);
        // The move of the mark W1 -> W2 holds FOR UPDATE on both rows until it commits, like the service of `POST /warehouse/:slug/main`.
        const move = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id IN (${warehouses.w1.id}, ${warehouses.w2.id}) ORDER BY id FOR UPDATE`;
            await tx.warehouse.update({ where: { id: warehouses.w1.id }, data: { main_kind: null } });
            await tx.warehouse.update({ where: { id: warehouses.w2.id }, data: { main_kind: "RAW_MATERIAL" } });
        });

        let settled = false;
        const save = create(po.po_slug, { destination_warehouse_slug: warehouses.w1.slug, items: [{ po_item_slug: po.po_item_slugs[0], quantity: 3 }] })
            .finally(() => { settled = true; });
        await waitForLockWaiters(1);
        expect(settled).toBe(false);
        await move.release();

        const response = await save;
        expect(response.status).toBe(422);
        expect((await body(response)).code).toBe("QC_DESTINATION_NOT_ALLOWED");
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(await prisma.qCIncoming.count({ where: { po_id: po.po_id } })).toBe(0);
    });
});
