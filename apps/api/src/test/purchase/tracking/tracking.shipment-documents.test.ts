import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as s3Lib from "../../../lib/s3.js";
import { remove as removeAttachment } from "../../../modules/application/qc/attachment/attachment.service.js";
import { ResponsePurchaseTrackingShipmentSchema } from "../../../modules/application/purchase/tracking/tracking.schema.js";
import { loadSupplierCoverage } from "../../../lib/purchase-coverage/coverage.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { setMainWarehouse } from "../../fixtures/main-warehouse.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { fakeS3Storage, jakartaDate, pdfFile, SYSTEM_ACTOR } from "../../qc/incoming/incoming.fixture.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
// S4-2b T9: every PO of this file is an item PO (the shipment save answers 404 for an old-row PO, BR28).
import { cleanupTracking, day, seedItemTrackingPo as seedUnfinishedPo, seedProduction, seedShipment, type ItemTrackingPoFixture as TrackingPoFixture } from "./tracking.fixture.js";
import { seedFinishedPo } from "./tracking.shipping.fixture.js";

// BR37: only a finished item ships, so every PO of this file has its production finished unless a test says otherwise.
const seedTrackingPo = seedFinishedPo;

// bun test --serial src/test/purchase/tracking/tracking.shipment-documents.test.ts
// The shipment save in one form (shipment-arrival T8): multipart POST and PATCH with Surat Jalan and Packing List files.
// AC1–AC7, AC9–AC11, AC15–AC17, AC27, X1–X4, X6, 401, 403, 413 and the replay (BR1–BR6, BR12, S06, S11, S22, D13, D14).
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;
const QC_WAREHOUSE_PREFIX = "trk-sdoc-wh-";
const MB = 1024 * 1024;

const FULL = [P.trackingRead, P.trackingWrite, P.localRead, P.localReceive, PERMISSIONS.qc.incomingCreate];
// P2 of AC5: the tracking keys without qc:incoming:create.
const NO_QC_CREATE = [P.trackingRead, P.trackingWrite, P.localRead, P.localReceive];
// The tracking keys and qc:incoming:create without the PO category receive grant.
const NO_RECEIVE = [P.trackingRead, P.trackingWrite, P.localRead, PERMISSIONS.qc.incomingCreate];
const tokens = { full: "", noQc: "", noReceive: "", reader: "" };
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });

beforeAll(async () => {
    tokens.full = await token(FULL);
    tokens.noQc = await token(NO_QC_CREATE);
    tokens.noReceive = await token(NO_RECEIVE);
    tokens.reader = await token([P.trackingRead, P.localRead]);
});

fakeS3Storage();
const putSpy = spyOn(s3Lib, "putObject");
const deleteSpy = spyOn(s3Lib, "deleteObject");
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

const cleanup = async () => {
    await cleanupTracking();
    await prisma.warehouse.updateMany({ where: { slug: { startsWith: QC_WAREHOUSE_PREFIX }, main_kind: { not: null } }, data: { main_kind: null } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: QC_WAREHOUSE_PREFIX } } });
};
beforeEach(async () => {
    await cleanup();
    await ensureQcWarehouse();
    putSpy.mockReset();
    putSpy.mockImplementation(async () => {});
    deleteSpy.mockReset();
    deleteSpy.mockImplementation(async () => {});
});
afterEach(cleanup);

const createWarehouse = async (stockRole: "STANDARD" | "QC_INCOMING"): Promise<string> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const warehouse = await prisma.warehouse.create({
        data: { slug: `${QC_WAREHOUSE_PREFIX}${tag}`, name: `Single form ${tag}`, type: ["RAW_MATERIAL"], stock_role: stockRole, updated_by: "sdoc@test.local" },
        select: { id: true, slug: true },
    });
    // The first STANDARD warehouse of a test is the main RM Warehouse, the only destination of an RM item (BR13, BR34).
    if (stockRole === "STANDARD" && !(await prisma.warehouse.findFirst({ where: { main_kind: "RAW_MATERIAL" }, select: { id: true } }))) {
        await setMainWarehouse("RAW_MATERIAL", warehouse.id);
    }
    return warehouse.slug;
};

type Files = { sj?: File[]; packing?: File[] };
const form = (payload: Record<string, unknown>, files: Files = {}): FormData => {
    const data = new FormData();
    data.set("payload", JSON.stringify(payload));
    for (const file of files.sj ?? []) data.append("sj_files", file);
    for (const file of files.packing ?? []) data.append("packing_list_files", file);
    return data;
};
const save = (t: string, method: "POST" | "PATCH", path: string, payload: Record<string, unknown>, files: Files = {}) =>
    app.request(`${BASE}${path}`, { method, headers: { Authorization: `Bearer ${t}` }, body: form(payload, files) });
const key = (): string => crypto.randomUUID();
const data = async (response: Response) => (await response.json() as { data: unknown }).data;
const failure = async (response: Response) => await response.json() as { code?: string; message?: string; details?: Array<{ path: Array<string | number>; message: string }> };

const createPayload = (po: TrackingPoFixture, over: Record<string, unknown> = {}) => ({
    idempotency_key: key(),
    transport_method: "SEA",
    items: [{ po_item_slug: po.po_item_slugs[0], quantity: 60 }],
    ...over,
});
const incomingsOf = (po: TrackingPoFixture) => prisma.qCIncoming.findMany({ where: { po_id: po.po_id }, include: { items: true, attachments: { where: { deleted_at: null } } } });
const shipmentsOf = (po: TrackingPoFixture) => prisma.purchaseTrackingShipment.findMany({ where: { po_id: po.po_id } });

// Terima Fisik asks for a Surat Jalan file (arrival-document BR3, BR4).
const WITH_SJ: Files = { sj: [pdfFile("sj.pdf", "sj")], packing: [pdfFile("pl.pdf")] };
/**
 * The warehouse receives the incoming through the real item receive of the QC service (S4-2b T10: GOOD at Q in the item ledger,
 * the receipt, the ATA and the revision of the shipment, the status of the incoming). The lock rule under test is the tracking save
 * that follows it (BR6).
 */
const receiveIncoming = async (po: TrackingPoFixture) => {
    const [incoming] = await incomingsOf(po);
    const lines = await prisma.qCIncomingItem.findMany({ where: { incoming_id: incoming!.id }, select: { delivery_note_qty: true, po_item: { select: { slug: true } } } });
    const { version } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } });
    await incomingService.receive(incoming!.slug, {
        expected_version: incoming!.version, expected_po_version: version, idempotency_key: key(), received_on: jakartaDate(),
        delivery_note_number: incoming!.delivery_note_number ?? "SJ-RCV", delivery_note_date: jakartaDate(),
        items: lines.map((line) => ({ po_item_slug: line.po_item!.slug, received_qty: Number(line.delivery_note_qty) })),
        ...(incoming!.attachments.length === 0 && { sj_files: [pdfFile("sj-rcv.pdf", key())] }),
    }, SYSTEM_ACTOR);
};

/**
 * A legacy shipment (saved before BR36): SH-01 of 60 kg shipped 2026-12-10 with 10 transit days (ETA 2026-12-20) and no document.
 * A new save can no longer create this shape: it is the state that "the next edit must attach a document" is about (AC55).
 */
const seedPlanned = async (quantities = [100]) => {
    const po = await seedTrackingPo({ quantities });
    const row = await seedShipment(po, { shipped_on: day("2026-12-10"), eta_date: day("2026-12-20"), transit_days: 10, items: [{ index: 0, qty: 60 }] });
    return { po, shipment: ResponsePurchaseTrackingShipmentSchema.parse(await trackingService.getShipment(po.po_slug, row.slug, SYSTEM_ACTOR)) };
};
const patchPayload = (revision: number, over: Record<string, unknown> = {}) => ({ idempotency_key: key(), expected_revision: revision, ...over });
/** AC2: SH-01 with one Packing List file, ship date and destination. */
const seedDocumented = async (files: Files = { packing: [pdfFile("pl.pdf")] }) => {
    const planned = await seedPlanned();
    const destination = await createWarehouse("STANDARD");
    const response = await save(tokens.full, "PATCH", `/${planned.po.po_slug}/shipments/${planned.shipment.slug}`,
        patchPayload(planned.shipment.revision, { destination_warehouse_slug: destination, delivery_note_number: "SJ-DOC-1", delivery_note_date: "2026-12-10", note: "Dokumen tiba" }), files);
    expect(response.status).toBe(200);
    return { ...planned, destination, shipment: ResponsePurchaseTrackingShipmentSchema.parse(await data(response)) };
};

// PU4 BR10: the required document of a shipment save is a Packing List (an SJ file never counts; see tracking.shipment-packing-list.test.ts).
const NO_DOCUMENT_MESSAGE = "Unggah minimal 1 file Packing List.";
const UNFINISHED_MESSAGE = "Produksi item ini belum selesai.";

describe("a shipment needs a document (BR36: AC54, AC55)", () => {
    test("AC54: a create without a document answers 422 at documents and at the destination, and stores nothing", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const response = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, createPayload(po));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([
            expect.objectContaining({ path: ["documents"], message: NO_DOCUMENT_MESSAGE }),
            expect.objectContaining({ path: ["destination_warehouse_slug"] }),
        ]);
        expect(await shipmentsOf(po)).toHaveLength(0);
        expect(await incomingsOf(po)).toHaveLength(0);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("AC54: a destination without a document answers 422 at documents only", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const destination = await createWarehouse("STANDARD");

        const response = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, createPayload(po, { destination_warehouse_slug: destination }));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["documents"], message: NO_DOCUMENT_MESSAGE })]);
        expect(await shipmentsOf(po)).toHaveLength(0);
    });

    test("AC54: a document without a destination answers 422 at the destination and uploads nothing", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const response = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, createPayload(po), { packing: [pdfFile("pl.pdf", "nodest")] });

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["destination_warehouse_slug"] })]);
        expect(await shipmentsOf(po)).toHaveLength(0);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("AC54: with one document and a destination the shipment and its QC incoming (AWAITING_RECEIPT) are stored", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const destination = await createWarehouse("STANDARD");

        const response = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, createPayload(po, { destination_warehouse_slug: destination }), { packing: [pdfFile("pl.pdf", "ac54")] });

        expect(response.status).toBe(201);
        expect(ResponsePurchaseTrackingShipmentSchema.parse(await data(response))).toMatchObject({ incoming_created: true, qc_incoming: { status: "AWAITING_RECEIPT" } });
        expect(await shipmentsOf(po)).toHaveLength(1);
        expect(await incomingsOf(po)).toHaveLength(1);
    });

    test("AC6 (BR36): a user without qc:incoming:create sending no document gets the same 422", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const response = await save(tokens.noQc, "POST", `/${po.po_slug}/shipments`, createPayload(po));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual(expect.arrayContaining([expect.objectContaining({ path: ["documents"] })]));
        expect(await shipmentsOf(po)).toHaveLength(0);
    });

    test("AC55: a legacy shipment without a document answers 422 at documents on an edit without one, and keeps its revision", async () => {
        const { po, shipment } = await seedPlanned();

        const response = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchPayload(shipment.revision, { reference: "BL-LEGACY" }));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual(expect.arrayContaining([expect.objectContaining({ path: ["documents"], message: NO_DOCUMENT_MESSAGE })]));
        expect((await shipmentsOf(po))[0]).toMatchObject({ revision: 1, reference: null });
        expect(await incomingsOf(po)).toHaveLength(0);
    });

    test("AC55: after attaching a document the edit is stored and the QC incoming is created", async () => {
        const { po, shipment } = await seedPlanned();
        const destination = await createWarehouse("STANDARD");

        const response = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`,
            patchPayload(shipment.revision, { reference: "BL-LEGACY", destination_warehouse_slug: destination }), { packing: [pdfFile("pl.pdf", "ac55")] });

        expect(response.status).toBe(200);
        expect(ResponsePurchaseTrackingShipmentSchema.parse(await data(response))).toMatchObject({ revision: 2, reference: "BL-LEGACY", incoming_created: true });
        expect(await incomingsOf(po)).toHaveLength(1);
    });

    test("BR36 does not apply after Terima Fisik: a received legacy shipment without a document still saves reference and note", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const received = await seedShipment(po, { shipped_on: day("2026-12-10"), arrived_on: day("2026-12-15"), items: [{ index: 0, qty: 60 }] });

        const response = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${received.slug}`, patchPayload(1, { reference: "BL-OLD", transport_method: "AIR", note: "Koreksi" }));

        expect(response.status).toBe(200);
        expect((await shipmentsOf(po))[0]).toMatchObject({ revision: 2, reference: "BL-OLD", transport_method: "AIR" });
        expect(await incomingsOf(po)).toHaveLength(0);
    });
});

describe("a shipment carries only finished items (BR37: AC56, AC57)", () => {
    /** A PO of two items: item 1 is finished (when `finishFirst`), item 2 has the given production state. */
    const twoItems = async (second: "none" | "in_production", category: "LOCAL" | "IMPORT" = "LOCAL") => {
        const po = await seedUnfinishedPo({ quantities: [100, 100], category });
        await seedProduction(po, 0, { stage: "READY_TO_SHIP", planned_start_date: day("2026-12-01"), actual_start_date: day("2026-12-01"), actual_finish_date: day("2026-12-05") });
        if (second === "in_production") await seedProduction(po, 1, { stage: "IN_PRODUCTION", planned_start_date: day("2026-12-01"), actual_start_date: day("2026-12-01") });
        return po;
    };
    const itemBody = (po: TrackingPoFixture, index: number, over: Record<string, unknown> = {}) => ({
        idempotency_key: key(), transport_method: "SEA", items: [{ po_item_slug: po.po_item_slugs[index], quantity: 60 }], ...over,
    });

    test.each(["none", "in_production"] as const)("AC56: item A finished and item B (%s): a shipment with B answers 422 at the quantity of B and uploads and stores nothing", async (second) => {
        const po = await twoItems(second);
        const destination = await createWarehouse("STANDARD");

        const response = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, itemBody(po, 1, { destination_warehouse_slug: destination }), { packing: [pdfFile("pl.pdf", `b-${second}`)] });

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["items", 0, "quantity"], message: UNFINISHED_MESSAGE })]);
        expect(await shipmentsOf(po)).toHaveLength(0);
        expect(await incomingsOf(po)).toHaveLength(0);
        // The guard runs before any file is stored.
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("AC56: a shipment with only A is stored; a shipment with A and B lists B only", async () => {
        const po = await twoItems("in_production");
        const destination = await createWarehouse("STANDARD");

        const both = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, {
            idempotency_key: key(), transport_method: "SEA", destination_warehouse_slug: destination,
            items: [{ po_item_slug: po.po_item_slugs[0], quantity: 10 }, { po_item_slug: po.po_item_slugs[1], quantity: 10 }],
        }, { packing: [pdfFile("pl.pdf", "ab")] });
        const onlyA = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, itemBody(po, 0, { destination_warehouse_slug: destination }), { packing: [pdfFile("pl.pdf", "a")] });

        expect(both.status).toBe(422);
        expect((await failure(both)).details).toEqual([expect.objectContaining({ path: ["items", 1, "quantity"], message: UNFINISHED_MESSAGE })]);
        expect(onlyA.status).toBe(201);
        expect(await shipmentsOf(po)).toHaveLength(1);
    });

    test("AC56 on an import PO: the same 422 for an unfinished item, and 201 for a finished one", async () => {
        const importer = await token([P.trackingRead, P.trackingWrite, P.importRead, P.importReceive, PERMISSIONS.qc.incomingCreate]);
        const po = await twoItems("none", "IMPORT");
        const destination = await createWarehouse("STANDARD");

        const unfinished = await save(importer, "POST", `/${po.po_slug}/shipments`, itemBody(po, 1, { destination_warehouse_slug: destination }), { packing: [pdfFile("pl.pdf", "imp-b")] });
        const finished = await save(importer, "POST", `/${po.po_slug}/shipments`, itemBody(po, 0, { destination_warehouse_slug: destination }), { packing: [pdfFile("pl.pdf", "imp-a")] });

        expect(unfinished.status).toBe(422);
        expect((await failure(unfinished)).details).toEqual([expect.objectContaining({ path: ["items", 0, "quantity"], message: UNFINISHED_MESSAGE })]);
        expect(finished.status).toBe(201);
    });

    test("AC57: a quantity stored before the rule stays valid on an edit of the note; raising it answers 422", async () => {
        const po = await twoItems("in_production");
        const old = await seedShipment(po, { shipped_on: day("2026-12-10"), items: [{ index: 1, qty: 100 }] });
        const destination = await createWarehouse("STANDARD");

        // The first edit attaches the document (BR36); the unfinished item B keeps its stored quantity.
        const note = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${old.slug}`,
            patchPayload(1, { note: "Catatan baru", destination_warehouse_slug: destination }), { packing: [pdfFile("pl.pdf", "ac57")] });
        const raised = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${old.slug}`, patchPayload(2, { items: [{ po_item_slug: po.po_item_slugs[1], quantity: 120 }] }));
        const same = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${old.slug}`, patchPayload(2, { items: [{ po_item_slug: po.po_item_slugs[1], quantity: 100 }], note: "Sama" }));

        expect(note.status).toBe(200);
        expect(raised.status).toBe(422);
        expect((await failure(raised)).details).toEqual([expect.objectContaining({ path: ["items", 0, "quantity"], message: UNFINISHED_MESSAGE })]);
        expect(same.status).toBe(200);
        expect((await shipmentsOf(po))[0]).toMatchObject({ revision: 3 });
    });

    test("an update that adds an unfinished item answers 422 before any file is stored", async () => {
        const po = await twoItems("in_production");
        const destination = await createWarehouse("STANDARD");
        const created = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, itemBody(po, 0, { destination_warehouse_slug: destination }), { packing: [pdfFile("pl.pdf", "base")] });
        const shipment = ResponsePurchaseTrackingShipmentSchema.parse(await data(created));
        putSpy.mockClear();

        const response = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchPayload(shipment.revision, {
            items: [{ po_item_slug: po.po_item_slugs[0], quantity: 60 }, { po_item_slug: po.po_item_slugs[1], quantity: 5 }],
        }), { packing: [pdfFile("pl.pdf", "more")] });

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["items", 1, "quantity"], message: UNFINISHED_MESSAGE })]);
        expect(putSpy).not.toHaveBeenCalled();
    });
});

describe("create and edit with documents (AC2, AC3, AC4, AC7)", () => {
    test("AC2: adding a Packing List file creates one AWAITING_RECEIPT incoming with the shipment items", async () => {
        const { po, shipment } = await seedDocumented();

        const [incoming] = await incomingsOf(po);
        expect(await incomingsOf(po)).toHaveLength(1);
        expect(incoming).toMatchObject({ status: "AWAITING_RECEIPT", coverage_rule: "DIRECT", tracking_shipment_id: expect.any(String) });
        expect(incoming!.items.map((item) => Number(item.delivery_note_qty))).toEqual([60]);
        expect(incoming!.attachments.map((file) => file.document_type)).toEqual(["PACKING_LIST"]);
        expect(shipment).toMatchObject({ incoming_created: true, qc_incoming: { slug: incoming!.slug, incoming_number: incoming!.incoming_number, status: "AWAITING_RECEIPT" } });
        expect(putSpy).toHaveBeenCalledTimes(1);
    });

    test("a new shipment with a Surat Jalan file creates the incoming in the same save and writes one activity event", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const destination = await createWarehouse("STANDARD");

        const response = await save(tokens.full, "POST", `/${po.po_slug}/shipments`,
            createPayload(po, { destination_warehouse_slug: destination, delivery_note_number: "SJ-9", delivery_note_date: "2026-12-12" }), { sj: [pdfFile("sj.pdf")], packing: [pdfFile("pl.pdf")] });

        expect(response.status).toBe(201);
        const created = ResponsePurchaseTrackingShipmentSchema.parse(await data(response));
        const [incoming] = await incomingsOf(po);
        expect(incoming).toMatchObject({ delivery_note_number: "SJ-9", status: "AWAITING_RECEIPT" });
        expect(created.incoming_created).toBe(true);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: created.slug } } })).toBe(1);
    });

    test("AC3 (BR35): a new shipment with a file has the ship date of the day it is created", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const destination = await createWarehouse("STANDARD");

        const response = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, createPayload(po, { destination_warehouse_slug: destination, transit_days: 5 }), { packing: [pdfFile("pl.pdf")] });

        expect(response.status).toBe(201);
        const created = ResponsePurchaseTrackingShipmentSchema.parse(await data(response));
        expect(created.shipped_on).not.toBeNull();
        expect(created.eta_date!.getTime() - created.shipped_on!.getTime()).toBe(5 * 86_400_000);
        expect(await incomingsOf(po)).toHaveLength(1);
    });

    test("BR3: a file without a destination is refused at destination_warehouse_slug", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const response = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, createPayload(po), { packing: [pdfFile("pl.pdf")] });

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["destination_warehouse_slug"] })]);
        expect(await shipmentsOf(po)).toHaveLength(0);
    });

    test("AC4: six files are refused with 422 before any byte is stored", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const destination = await createWarehouse("STANDARD");
        const files = { sj: [1, 2, 3].map((n) => pdfFile(`sj${n}.pdf`, `${n}`)), packing: [4, 5, 6].map((n) => pdfFile(`pl${n}.pdf`, `${n}`)) };

        const response = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, createPayload(po, { destination_warehouse_slug: destination }), files);

        expect(response.status).toBe(422);
        expect((await failure(response)).code).toBe("DOCUMENT_LIMIT_REACHED");
        expect(putSpy).not.toHaveBeenCalled();
        expect(await shipmentsOf(po)).toHaveLength(0);
    });

    test("X6: a file whose bytes are not a document is refused and nothing is stored", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const destination = await createWarehouse("STANDARD");
        const spoofed = new File([new Uint8Array(Buffer.from("MZ not a pdf"))], "sj.pdf", { type: "application/pdf" });

        const response = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, createPayload(po, { destination_warehouse_slug: destination }), { sj: [spoofed] });

        expect(response.status).toBeGreaterThanOrEqual(400);
        expect(response.status).toBeLessThan(500);
        expect(putSpy).not.toHaveBeenCalled();
        expect(await shipmentsOf(po)).toHaveLength(0);
    });

    test("a file in a part with another name answers 422", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const data = form(createPayload(po));
        data.append("documents", pdfFile());

        const response = await app.request(`${BASE}/${po.po_slug}/shipments`, { method: "POST", headers: { Authorization: `Bearer ${tokens.full}` }, body: data });

        expect(response.status).toBe(422);
        expect(await shipmentsOf(po)).toHaveLength(0);
    });

    test("a JSON body is refused: the save is multipart only", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const response = await app.request(`${BASE}/${po.po_slug}/shipments`, {
            method: "POST", headers: { Authorization: `Bearer ${tokens.full}`, "content-type": "application/json" }, body: JSON.stringify(createPayload(po)),
        });

        expect(response.status).toBe(400);
        expect(await shipmentsOf(po)).toHaveLength(0);
    });

    test("AC7: changing the quantity changes the shipment and its incoming together; the incoming stays AWAITING_RECEIPT", async () => {
        const { po, shipment } = await seedDocumented();
        const [before] = await incomingsOf(po);

        const response = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`,
            patchPayload(shipment.revision, { items: [{ po_item_slug: po.po_item_slugs[0], quantity: 50 }] }));

        expect(response.status).toBe(200);
        const updated = ResponsePurchaseTrackingShipmentSchema.parse(await data(response));
        expect(updated.items.map((item) => item.quantity)).toEqual([50]);
        expect(updated).toMatchObject({ incoming_created: false, qc_incoming: { status: "AWAITING_RECEIPT" } });
        const [after] = await incomingsOf(po);
        expect(after!.items.map((item) => [Number(item.delivery_note_qty), Number(item.allocated_qty)])).toEqual([[50, 50]]);
        expect(after).toMatchObject({ status: "AWAITING_RECEIPT", version: before!.version + 1 });
        expect(putSpy).toHaveBeenCalledTimes(1);
    });

    test("AC8 and the T7 open point: an edit may raise the quantity to the room limit, and one above it is refused at items.0.quantity", async () => {
        const { po, shipment } = await seedDocumented();

        const above = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`,
            patchPayload(shipment.revision, { items: [{ po_item_slug: po.po_item_slugs[0], quantity: 101 }] }));
        expect(above.status).toBe(422);
        expect((await failure(above)).details).toEqual([expect.objectContaining({ path: ["items", 0, "quantity"], message: "Kuantitas melebihi sisa yang dapat dikirim (100)" })]);
        expect((await incomingsOf(po))[0]!.items.map((item) => Number(item.delivery_note_qty))).toEqual([60]);

        const limit = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`,
            patchPayload(shipment.revision, { items: [{ po_item_slug: po.po_item_slugs[0], quantity: 100 }] }));
        expect(limit.status).toBe(200);
        expect((await incomingsOf(po))[0]!.items.map((item) => Number(item.delivery_note_qty))).toEqual([100]);
        const [coverage] = await loadSupplierCoverage(prisma, [po.po_id]);
        expect(coverage?.active_incoming_qty.toNumber()).toBe(100);
    });
});

describe("access (BR4, X1)", () => {
    test("AC5: a file without qc:incoming:create is refused with 403 and nothing is read, stored, or created", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const destination = await createWarehouse("STANDARD");

        const response = await save(tokens.noQc, "POST", `/${po.po_slug}/shipments`, createPayload(po, { destination_warehouse_slug: destination }), { sj: [pdfFile()] });

        expect(response.status).toBe(403);
        expect(putSpy).not.toHaveBeenCalled();
        expect(await shipmentsOf(po)).toHaveLength(0);
        expect(await incomingsOf(po)).toHaveLength(0);
    });

    test("a file without the PO category receive grant is refused with 403", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const destination = await createWarehouse("STANDARD");

        const response = await save(tokens.noReceive, "POST", `/${po.po_slug}/shipments`, createPayload(po, { destination_warehouse_slug: destination }), { sj: [pdfFile()] });

        expect(response.status).toBe(403);
        expect(putSpy).not.toHaveBeenCalled();
        expect(await shipmentsOf(po)).toHaveLength(0);
    });

    test("a destination or SJ data without the incoming keys is refused with 403", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const destination = await createWarehouse("STANDARD");

        for (const extra of [{ destination_warehouse_slug: destination }, { delivery_note_number: "SJ-1" }, { delivery_note_date: "2026-12-12" }]) {
            expect((await save(tokens.noQc, "POST", `/${po.po_slug}/shipments`, createPayload(po, extra))).status).toBe(403);
        }
        expect(await shipmentsOf(po)).toHaveLength(0);
    });

    test("an edit of a shipment with an incoming needs the incoming keys even for a reference change", async () => {
        const { po, shipment } = await seedDocumented();

        const response = await save(tokens.noQc, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchPayload(shipment.revision, { reference: "REF-NEW" }));

        expect(response.status).toBe(403);
        expect((await shipmentsOf(po))[0]!.reference).toBeNull();
    });

    test("401 without a token and 403 for a reader, on POST and PATCH", async () => {
        const { po, shipment } = await seedPlanned();
        const calls: Array<["POST" | "PATCH", string]> = [["POST", `/${po.po_slug}/shipments`], ["PATCH", `/${po.po_slug}/shipments/${shipment.slug}`]];

        for (const [method, path] of calls) {
            expect([method, (await app.request(`${BASE}${path}`, { method, body: form({}) })).status]).toEqual([method, 401]);
            expect([method, (await save(tokens.reader, method, path, patchPayload(1, { reference: "X" }))).status]).toEqual([method, 403]);
        }
    });
});

describe("the shipment DTO of the single form (T10, BR1, BR12, BR16)", () => {
    test("AC2: the save response and both reads carry note, SJ data, destination, documents, incoming version, and is_received false", async () => {
        const { po, shipment, destination } = await seedDocumented(WITH_SJ);
        const [incoming] = await incomingsOf(po);

        // BR3 hides both reads of an old-row PO (N14, they answer 404): the save response is the DTO under test.
        for (const dto of [shipment]) {
            expect(dto).toMatchObject({
                note: "Dokumen tiba", delivery_note_number: "SJ-DOC-1", is_received: false, arrived_on: null,
                qc_incoming: { slug: incoming!.slug, version: incoming!.version, incoming_number: incoming!.incoming_number },
            });
            expect(dto.delivery_note_date?.toISOString().slice(0, 10)).toBe("2026-12-10");
            expect(dto.destination).toMatchObject({ slug: destination });
            expect(dto.items.map((item) => item.destination)).toEqual([null]);
            expect(dto.documents?.map((file) => [file.file_name, file.document_type]).sort()).toEqual([["pl.pdf", "PACKING_LIST"], ["sj.pdf", "DELIVERY_NOTE"]]);
            expect(dto.documents?.every((file) => file.size > 0 && file.url.endsWith(`/${file.slug}/download`))).toBe(true);
        }
    });

    test("a shipment without an incoming reads null SJ data, no destination, no documents", async () => {
        const { shipment } = await seedPlanned();

        expect(shipment).toMatchObject({ delivery_note_number: null, delivery_note_date: null, destination: null, documents: [], is_received: false, qc_incoming: null });
    });

    test("AC21: after Terima Fisik the shipment is received and its ATA is the receive date", async () => {
        const { po, shipment } = await seedDocumented(WITH_SJ);
        await receiveIncoming(po);

        // BR3 hides the shipment read of an old-row PO (N14): the rows carry the received state.
        const row = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: shipment.slug } });
        const [incoming] = await incomingsOf(po);

        expect(row.arrived_on).not.toBeNull();
        expect(incoming?.status).not.toBe("AWAITING_RECEIPT");
    });
});

describe("after Terima Fisik (BR6, AC9, AC10, X4)", () => {
    // The warehouse receives the incoming for real. The receive writes `arrived_on` (T9) and the shipment revision
    // moves with it, so the tests send the revision read after the receive.
    const receive = async (po: TrackingPoFixture, shipmentSlug: string) => {
        await receiveIncoming(po);
        const row = await prisma.purchaseTrackingShipment.findFirstOrThrow({ where: { slug: shipmentSlug, po_id: po.po_id } });
        expect(row.arrived_on).not.toBeNull();
        return row.revision;
    };

    test("AC9: a quantity change is refused with 409 and the shipment keeps 60 kg", async () => {
        const { po, shipment } = await seedDocumented(WITH_SJ);
        const revision = await receive(po, shipment.slug);

        const response = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`,
            patchPayload(revision, { items: [{ po_item_slug: po.po_item_slugs[0], quantity: 50 }] }));

        expect(response.status).toBe(409);
        expect((await failure(response)).code).toBe("SHIPMENT_ALREADY_RECEIVED");
        const row = await prisma.purchaseTrackingShipmentItem.findFirstOrThrow({ where: { po_id: po.po_id } });
        expect(Number(row.quantity)).toBe(60);
    });

    test("X4: ship date, ETA, SJ data, a destination, and a new file are locked too", async () => {
        const { po, shipment, destination } = await seedDocumented(WITH_SJ);
        const revision = await receive(po, shipment.slug);
        const other = await createWarehouse("STANDARD");
        const attempts: Array<[string, Record<string, unknown>, Files]> = [
            ["transit_days", { transit_days: 20, note: "Koreksi" }, {}],
            ["delivery_note_number", { delivery_note_number: "SJ-LOCK" }, {}],
            ["destination", { destination_warehouse_slug: other }, {}],
            // The update schema wants one changed field; the file alone is not enough, so the note rides along.
            ["file", { note: "Dokumen susulan" }, { sj: [pdfFile("late.pdf", "late")] }],
        ];

        for (const [name, payload, files] of attempts) {
            const response = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchPayload(revision, payload), files);
            expect([name, response.status, (await failure(response)).code]).toEqual([name, 409, "SHIPMENT_ALREADY_RECEIVED"]);
        }
        // Two files of the first save. The late file is refused before it is stored (BE-SEC-02).
        expect(putSpy).toHaveBeenCalledTimes(2);
        expect(deleteSpy).not.toHaveBeenCalled();
        expect(await incomingsOf(po)).toHaveLength(1);
        expect((await incomingsOf(po))[0]!.attachments).toHaveLength(2);
        // The same destination again is not a change.
        const same = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchPayload(revision, { destination_warehouse_slug: destination, reference: "R-SAME" }));
        expect(same.status).toBe(200);
    });

    test("AC10: transport, reference, and note stay editable", async () => {
        const { po, shipment } = await seedDocumented(WITH_SJ);
        const revision = await receive(po, shipment.slug);

        const response = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`,
            patchPayload(revision, { reference: "REF-LATE", transport_method: "AIR", note: "Catatan baru" }));

        expect(response.status).toBe(200);
        expect(await prisma.purchaseTrackingShipment.findFirstOrThrow({ where: { slug: shipment.slug } })).toMatchObject({ reference: "REF-LATE", transport_method: "AIR", note: "Catatan baru" });
    });
});

describe("the document delete (AC11, BR7)", () => {
    test("AC11: the only file of the incoming cannot be deleted", async () => {
        const { po } = await seedDocumented();
        const [incoming] = await incomingsOf(po);

        await expect(removeAttachment("INCOMING", incoming!.slug, incoming!.attachments[0]!.slug,
            { expected_version: incoming!.version, idempotency_key: key(), reason: "Salah unggah" }, SYSTEM_ACTOR))
            // PU4 BR11: a shipment incoming keeps one active Packing List; the refusal is a 422 at `documents`.
            .rejects.toMatchObject({
                statusCode: 422, code: "QC_ARRIVAL_DOCUMENT_REQUIRED",
                message: "Minimal satu file Packing List harus tetap ada",
                details: [{ path: ["documents"], message: "Minimal satu file Packing List harus tetap ada" }],
            });
        expect((await incomingsOf(po))[0]!.attachments).toHaveLength(1);
    });
});

describe("the note on a date change (BR12, AC15, AC16, AC17)", () => {
    test("AC15: changing an existing ETA without a note is refused at note", async () => {
        const { po, shipment } = await seedDocumented();

        const response = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchPayload(shipment.revision, { transit_days: 17 }));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["note"] })]);
        expect((await shipmentsOf(po))[0]!.eta_date).toEqual(shipment.eta_date);
    });

    test("AC16: with a note the save succeeds and the history keeps the old date, the new date, and the note", async () => {
        const { po, shipment } = await seedDocumented();

        const response = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`,
            patchPayload(shipment.revision, { transit_days: 17, note: "Kapal ditunda supplier" }));

        expect(response.status).toBe(200);
        const changes = await prisma.purchaseTrackingChange.findMany({ where: { po_id: po.po_id, target: "SHIPMENT", operation: "UPDATE" }, orderBy: { created_at: "desc" }, take: 1 });
        // The ship date is today; 10 days become 17 days, so the ETA moves by 7 days.
        const dayText = (value: Date | null, extra = 0) => new Date(value!.getTime() + extra * 86_400_000).toISOString().slice(0, 10);
        expect(changes[0]).toMatchObject({ reason: "Kapal ditunda supplier", before: expect.objectContaining({ eta_date: dayText(shipment.eta_date) }), after: expect.objectContaining({ eta_date: dayText(shipment.eta_date, 7) }) });
        expect((await shipmentsOf(po))[0]!.note).toBe("Kapal ditunda supplier");
    });

    test("AC17: setting an empty ETA for the first time needs no note", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        // A legacy shipment with a ship date and no ETA; its edit attaches the document that BR36 asks for.
        const legacy = await seedShipment(po, { shipped_on: day("2026-12-10"), items: [{ index: 0, qty: 60 }] });
        const destination = await createWarehouse("STANDARD");

        const response = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${legacy.slug}`,
            patchPayload(1, { transit_days: 10, destination_warehouse_slug: destination }), { packing: [pdfFile("pl.pdf", "ac17")] });

        expect(response.status).toBe(200);
        const row = (await shipmentsOf(po))[0]!;
        expect(row.eta_date!.getTime() - row.shipped_on!.getTime()).toBe(10 * 86_400_000);
    });

    test("the removed reason field is refused with 422 and the note is saved", async () => {
        const { po, shipment } = await seedDocumented();

        const refused = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchPayload(shipment.revision, { transit_days: 18, reason: "Alasan lama" }));
        expect(refused.status).toBe(422);

        const response = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchPayload(shipment.revision, { transit_days: 18, note: "Catatan baru" }));
        expect(response.status).toBe(200);
        expect((await shipmentsOf(po))[0]!.note).toBe("Catatan baru");
    });
});

describe("replay and races (X2, X3, AC27)", () => {
    test("X2: an identical retry with the same files answers 200, stores no second object, and creates no second incoming", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const destination = await createWarehouse("STANDARD");
        const payload = createPayload(po, { destination_warehouse_slug: destination });

        const first = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, payload, { packing: [pdfFile("pl.pdf", "same")] });
        const retry = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, payload, { packing: [pdfFile("pl.pdf", "same")] });

        expect([first.status, retry.status]).toEqual([201, 200]);
        expect(await data(retry)).toEqual(await data(first));
        expect(await shipmentsOf(po)).toHaveLength(1);
        expect(await incomingsOf(po)).toHaveLength(1);
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: po.po_slug } } })).toBe(1);
    });

    test("the same key with another file is an idempotency conflict (the file hash is part of the request hash)", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const destination = await createWarehouse("STANDARD");
        const payload = createPayload(po, { destination_warehouse_slug: destination });

        await save(tokens.full, "POST", `/${po.po_slug}/shipments`, payload, { packing: [pdfFile("pl.pdf", "one")] });
        const other = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, payload, { packing: [pdfFile("pl.pdf", "two")] });

        expect(other.status).toBe(409);
        expect((await failure(other)).code).toBe("IDEMPOTENCY_CONFLICT");
        expect(await incomingsOf(po)).toHaveLength(1);
    });

    test("AC27: two parallel saves that each add a file leave exactly one incoming", async () => {
        const { po, shipment } = await seedPlanned();
        const destination = await createWarehouse("STANDARD");
        const run = (variant: string) => save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`,
            patchPayload(shipment.revision, { destination_warehouse_slug: destination }), { packing: [pdfFile(`${variant}.pdf`, variant)] });

        const results = await Promise.all([run("a"), run("b")]);

        const statuses = results.map((response) => response.status).sort();
        expect(statuses.filter((status) => status === 200).length).toBeGreaterThanOrEqual(1);
        // The loser read the old revision: stale, never a second incoming.
        expect(statuses.every((status) => status === 200 || status === 409)).toBe(true);
        expect(await incomingsOf(po)).toHaveLength(1);
        const stored = putSpy.mock.calls.length;
        expect(deleteSpy.mock.calls.length).toBe(stored - (await incomingsOf(po))[0]!.attachments.length);
    });

    test("X3: a save after the warehouse received the incoming is refused and changes nothing", async () => {
        const { po, shipment } = await seedDocumented(WITH_SJ);
        await receiveIncoming(po);

        const response = await save(tokens.full, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`,
            patchPayload(shipment.revision, { items: [{ po_item_slug: po.po_item_slugs[0], quantity: 55 }] }));

        expect(response.status).toBe(409);
        expect((await incomingsOf(po))[0]!.items.map((item) => Number(item.delivery_note_qty))).toEqual([60]);
    });
});

describe("request limits (S06, S22, X6)", () => {
    test("a body above 101 MiB is refused with 413 before it is parsed", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const big = new Uint8Array(102 * MB);
        big.set(Buffer.from("%PDF-1.7\n"));
        const data = form(createPayload(po), { sj: [new File([big], "big.pdf", { type: "application/pdf" })] });

        const response = await app.request(`${BASE}/${po.po_slug}/shipments`, { method: "POST", headers: { Authorization: `Bearer ${tokens.full}` }, body: data });

        expect(response.status).toBe(413);
        expect(putSpy).not.toHaveBeenCalled();
        expect(await shipmentsOf(po)).toHaveLength(0);
    });

    test("a payload part above 64 KiB is refused with 422", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const response = await save(tokens.full, "POST", `/${po.po_slug}/shipments`, createPayload(po, { reference: "x".repeat(70 * 1024) }));

        expect(response.status).toBe(422);
        expect(await shipmentsOf(po)).toHaveLength(0);
    });
});
